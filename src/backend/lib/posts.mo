import Principal "mo:core/Principal";
import Map "mo:core/Map";
import Nat "mo:core/Nat";
import Int "mo:core/Int";
import Order "mo:core/Order";
import Runtime "mo:core/Runtime";
import Time "mo:core/Time";
import Storage "mo:caffeineai-object-storage/Storage";
import Types "../types/posts";
import CategoryTypes "../types/categories";
import UserTypes "../types/users";
import UsersLib "../lib/users";
import AdminLib "../lib/admin";
import CategoriesLib "../lib/categories";
import ContributorTypes "../types/contributors";
import AccessControl "mo:caffeineai-authorization/access-control";

module {
  // Maximum size of a single uploaded post image, in bytes (3 MB). Applies to
  // every new post image write (create and edit). Images already stored above
  // this limit are left untouched and remain readable.
  public let MAX_POST_IMAGE_BYTES : Nat = 3145728;

  // Maximum size of a single uploaded comment image, in bytes (2 MB). Applies
  // to every new comment image write. Images already stored above this limit
  // are left untouched and remain readable.
  public let MAX_COMMENT_IMAGE_BYTES : Nat = 2097152;

  func validateCommentImageSize(blob : Storage.ExternalBlob) {
    if (blob.size() > MAX_COMMENT_IMAGE_BYTES) {
      Runtime.trap("That image is too large. Please choose one under 2 MB.");
    };
  };

  func validatePostImageSize(blob : Storage.ExternalBlob) {
    if (blob.size() > MAX_POST_IMAGE_BYTES) {
      Runtime.trap("That image is too large. Please choose one under 3 MB.");
    };
  };

  func validatePostImages(images : [Types.PostImage]) {
    for (image in images.values()) {
      validatePostImageSize(image.blob);
    };
  };

  func compareVoteKey(a : (Nat, Principal), b : (Nat, Principal)) : Order.Order {
    switch (Nat.compare(a.0, b.0)) {
      case (#less) #less;
      case (#greater) #greater;
      case (#equal) { Principal.compare(a.1, b.1) };
    };
  };

  // The length cap applies to every save, draft or published. The required
  // fields (title, body, category) are enforced only when the post is being
  // published: a draft may be saved with any of them empty.
  func validateLength(title : Text, body : Text, maxPostLength : Nat) {
    if (title.size() > maxPostLength or body.size() > maxPostLength) {
      Runtime.trap("Post exceeds the maximum allowed length");
    };
  };

  func validatePublishContent(title : Text, body : Text, category : Text, maxPostLength : Nat) {
    if (title.trim(#char ' ') == "") {
      Runtime.trap("Post title cannot be empty");
    };
    if (body.trim(#char ' ') == "") {
      Runtime.trap("Post body cannot be empty");
    };
    if (category.trim(#char ' ') == "") {
      Runtime.trap("Post category cannot be empty");
    };
    validateLength(title, body, maxPostLength);
  };

  func validateForStatus(status : Types.PostStatus, title : Text, body : Text, category : Text, maxPostLength : Nat) {
    switch (status) {
      case (#published) { validatePublishContent(title, body, category, maxPostLength) };
      case (#draft) { validateLength(title, body, maxPostLength) };
    };
  };

  // The single create path for both drafts and published posts. `input.status`
  // decides which validation applies and what status the stored post carries.
  // `tagIds` are validated against the post's category; an unknown or foreign
  // tag id is rejected.
  public func createPost(posts : Map.Map<Nat, Types.Post>, tagStore : CategoryTypes.TagStore, id : Nat, author : Principal, input : Types.CreatePostInput, maxPostLength : Nat) : Types.Post {
    if (input.images.size() > 4) {
      Runtime.trap("A post can have at most 4 images");
    };
    validatePostImages(input.images);
    validateForStatus(input.status, input.title, input.body, input.category, maxPostLength);
    let tagIds = switch (CategoriesLib.validateTagIds(tagStore, input.category, input.tagIds)) {
      case (#ok(ids)) { ids };
      case (#err(e)) { Runtime.trap(e) };
    };
    let now = Time.now();
    let post : Types.Post = {
      id;
      author;
      title = input.title;
      body = input.body;
      link = input.link;
      category = input.category;
      tagIds;
      images = input.images;
      createdAt = now;
      updatedAt = now;
      status = input.status;
      score = 0;
      commentCount = 0;
    };
    posts.add(id, post);
    post
  };

  public func getPost(posts : Map.Map<Nat, Types.Post>, id : Nat) : ?Types.Post {
    posts.get(id)
  };

  public func deletePost(
    posts : Map.Map<Nat, Types.Post>,
    postVotes : Map.Map<(Nat, Principal), Int>,
    commentVotes : Map.Map<(Nat, Principal), Int>,
    comments : Map.Map<Nat, Types.Comment>,
    users : Map.Map<Principal, UserTypes.User>,
    id : Nat,
  ) : () {
    switch (posts.get(id)) {
      case (?post) {
        removeVotesFor(postVotes, users, id, post.author);
        removeCommentsForPost(comments, commentVotes, users, id);
        posts.remove(id);
      };
      case null {};
    };
  };

  public func updatePost(
    posts : Map.Map<Nat, Types.Post>,
    tagStore : CategoryTypes.TagStore,
    accessControlState : AccessControl.AccessControlState,
    contributors : Map.Map<Principal, ContributorTypes.Contributor>,
    id : Nat,
    author : Principal,
    input : Types.UpdatePostInput,
    maxPostLength : Nat,
  ) : Types.Post {
    let post = posts.get(id) ?? Runtime.trap("Post not found");
    if (not AdminLib.canModerateContent(accessControlState, contributors, author, post.author)) {
      Runtime.trap("Cannot edit content authored by an admin: contributors cannot moderate admin content.");
    };
    if (post.author != author) {
      Runtime.trap("Only the author can edit this post");
    };
    if (input.images.size() > 4) {
      Runtime.trap("A post can have at most 4 images");
    };
    validatePostImages(input.images);
    // The same single-path rule as create: publishing requires the required
    // fields, saving as a draft does not.
    validateForStatus(input.status, input.title, input.body, input.category, maxPostLength);
    let tagIds = switch (CategoriesLib.validateTagIds(tagStore, input.category, input.tagIds)) {
      case (#ok(ids)) { ids };
      case (#err(e)) { Runtime.trap(e) };
    };
    let updated : Types.Post = {
      post with
      title = input.title;
      body = input.body;
      link = input.link;
      category = input.category;
      tagIds;
      images = input.images;
      status = input.status;
      updatedAt = Time.now();
    };
    posts.add(id, updated);
    updated
  };

  public func deleteOwnPost(
    posts : Map.Map<Nat, Types.Post>,
    postVotes : Map.Map<(Nat, Principal), Int>,
    commentVotes : Map.Map<(Nat, Principal), Int>,
    comments : Map.Map<Nat, Types.Comment>,
    users : Map.Map<Principal, UserTypes.User>,
    accessControlState : AccessControl.AccessControlState,
    contributors : Map.Map<Principal, ContributorTypes.Contributor>,
    id : Nat,
    author : Principal,
  ) : () {
    let post = posts.get(id) ?? Runtime.trap("Post not found");
    if (not AdminLib.canModerateContent(accessControlState, contributors, author, post.author)) {
      Runtime.trap("Cannot delete content authored by an admin: contributors cannot moderate admin content.");
    };
    if (post.author != author) {
      Runtime.trap("Only the author can delete this post");
    };
    removeVotesFor(postVotes, users, id, post.author);
    removeCommentsForPost(comments, commentVotes, users, id);
    posts.remove(id);
  };

  // ------------------------------------------------------------------
  // Draft operations
  //
  // Drafts are posts with status #draft, stored in the same `posts` map and
  // created/edited through the same create/update path above. These helpers
  // are the thin author-scoped surface the draft endpoints delegate to; they
  // add no separate storage and no separate validation rules.
  // ------------------------------------------------------------------

  func requireDraft(posts : Map.Map<Nat, Types.Post>, id : Nat) : Types.Post {
    let post = posts.get(id) ?? Runtime.trap("Draft not found");
    switch (post.status) {
      case (#draft) { post };
      case (#published) { Runtime.trap("Draft not found") };
    };
  };

  // Save a new private draft through the unified create path.
  public func saveDraft(
    posts : Map.Map<Nat, Types.Post>,
    tagStore : CategoryTypes.TagStore,
    id : Nat,
    author : Principal,
    input : Types.DraftInput,
    maxPostLength : Nat,
  ) : Types.Post {
    createPost(
      posts,
      tagStore,
      id,
      author,
      {
        title = input.title;
        body = input.body;
        link = input.link;
        category = input.category;
        tagIds = input.tagIds;
        status = #draft;
        images = input.images;
      },
      maxPostLength,
    )
  };

  // Edit an existing draft through the unified update path.
  public func updateDraft(
    posts : Map.Map<Nat, Types.Post>,
    tagStore : CategoryTypes.TagStore,
    accessControlState : AccessControl.AccessControlState,
    contributors : Map.Map<Principal, ContributorTypes.Contributor>,
    id : Nat,
    author : Principal,
    input : Types.DraftInput,
    maxPostLength : Nat,
  ) : Types.Post {
    let draft = requireDraft(posts, id);
    if (draft.author != author) {
      Runtime.trap("Only the author can edit this draft");
    };
    updatePost(
      posts,
      tagStore,
      accessControlState,
      contributors,
      id,
      author,
      {
        title = input.title;
        body = input.body;
        link = input.link;
        category = input.category;
        tagIds = input.tagIds;
        status = #draft;
        images = input.images;
      },
      maxPostLength,
    )
  };

  // Publish a draft by flipping its status through the unified update path,
  // which enforces the required fields for a published post.
  public func publishDraft(
    posts : Map.Map<Nat, Types.Post>,
    tagStore : CategoryTypes.TagStore,
    accessControlState : AccessControl.AccessControlState,
    contributors : Map.Map<Principal, ContributorTypes.Contributor>,
    id : Nat,
    author : Principal,
    maxPostLength : Nat,
  ) : Types.Post {
    let draft = requireDraft(posts, id);
    if (draft.author != author) {
      Runtime.trap("Only the author can publish this draft");
    };
    updatePost(
      posts,
      tagStore,
      accessControlState,
      contributors,
      id,
      author,
      {
        title = draft.title;
        body = draft.body;
        link = draft.link;
        category = draft.category;
        tagIds = draft.tagIds;
        status = #published;
        images = draft.images;
      },
      maxPostLength,
    )
  };

  public func deleteOwnDraft(
    posts : Map.Map<Nat, Types.Post>,
    id : Nat,
    author : Principal,
  ) : () {
    let draft = requireDraft(posts, id);
    if (draft.author != author) {
      Runtime.trap("Only the author can delete this draft");
    };
    posts.remove(id);
  };

  public func listDraftsByAuthor(
    posts : Map.Map<Nat, Types.Post>,
    author : Principal,
  ) : [Types.Post] {
    posts.toArray()
      .map(func (kv) = kv.1)
      .filter(func p = p.status == #draft and p.author == author)
      .sort(func (a, b) = Int.compare(b.updatedAt, a.updatedAt))
  };

  public func listPosts(posts : Map.Map<Nat, Types.Post>) : [Types.Post] {
    posts.toArray().map(func (kv) = kv.1).filter(func p = p.status == #published)
  };

  public func listPostsByCategory(posts : Map.Map<Nat, Types.Post>, category : Text) : [Types.Post] {
    listPosts(posts).filter(func p = p.category == category)
  };

  public func listPostsByAuthor(posts : Map.Map<Nat, Types.Post>, author : Principal) : [Types.Post] {
    listPosts(posts).filter(func p = p.author == author)
  };

  public func searchPosts(posts : Map.Map<Nat, Types.Post>, searchTerm : Text) : [Types.Post] {
    let term = searchTerm.toLower();
    listPosts(posts).filter(func p = p.title.toLower().contains(#text term))
  };

  public func sortPosts(posts : [Types.Post], sort : Types.SortMode) : [Types.Post] {
    switch (sort) {
      case (#new) { posts.sort(func (a, b) = Int.compare(b.createdAt, a.createdAt)) };
      case (#top) { posts.sort(func (a, b) = Int.compare(b.score, a.score)) };
      case (#hot) {
        let now = Time.now();
        posts.sort(func (a, b) {
          let aAge = if (now > a.createdAt) { (now - a.createdAt) / 3600000000000 } else { 0 };
          let bAge = if (now > b.createdAt) { (now - b.createdAt) / 3600000000000 } else { 0 };
          let aHot = a.score * 1000000 / (1 + aAge);
          let bHot = b.score * 1000000 / (1 + bAge);
          Int.compare(bHot, aHot)
        })
      };
    };
  };

  public func addComment(comments : Map.Map<Nat, Types.Comment>, id : Nat, postId : Nat, parentId : ?Nat, author : Principal, body : Text, image : ?Storage.ExternalBlob) : Types.Comment {
    switch (image) {
      case (?blob) { validateCommentImageSize(blob) };
      case null {};
    };
    let comment : Types.Comment = {
      id;
      postId;
      parentId;
      author;
      body;
      image;
      createdAt = Time.now();
      score = 0;
    };
    comments.add(id, comment);
    comment
  };

  public func getComments(comments : Map.Map<Nat, Types.Comment>, postId : Nat) : [Types.Comment] {
    listComments(comments).filter(func c = c.postId == postId)
  };

  public func listComments(comments : Map.Map<Nat, Types.Comment>) : [Types.Comment] {
    comments.toArray().map(func (kv) = kv.1)
  };

  public func listCommentsByAuthor(comments : Map.Map<Nat, Types.Comment>, author : Principal) : [Types.Comment] {
    listComments(comments).filter(func c = c.author == author)
  };

  public func deleteComment(
    comments : Map.Map<Nat, Types.Comment>,
    commentVotes : Map.Map<(Nat, Principal), Int>,
    users : Map.Map<Principal, UserTypes.User>,
    id : Nat,
  ) : () {
    removeCommentTree(comments, commentVotes, users, id);
  };

  public func updateComment(
    comments : Map.Map<Nat, Types.Comment>,
    accessControlState : AccessControl.AccessControlState,
    contributors : Map.Map<Principal, ContributorTypes.Contributor>,
    id : Nat,
    author : Principal,
    body : Text,
  ) : Types.Comment {
    let comment = comments.get(id) ?? Runtime.trap("Comment not found");
    if (not AdminLib.canModerateContent(accessControlState, contributors, author, comment.author)) {
      Runtime.trap("Cannot edit content authored by an admin: contributors cannot moderate admin content.");
    };
    if (comment.author != author) {
      Runtime.trap("Only the author can edit this comment");
    };
    let updated : Types.Comment = { comment with body };
    comments.add(id, updated);
    updated
  };

  public func deleteOwnComment(
    comments : Map.Map<Nat, Types.Comment>,
    commentVotes : Map.Map<(Nat, Principal), Int>,
    users : Map.Map<Principal, UserTypes.User>,
    accessControlState : AccessControl.AccessControlState,
    contributors : Map.Map<Principal, ContributorTypes.Contributor>,
    id : Nat,
    author : Principal,
  ) : () {
    let comment = comments.get(id) ?? Runtime.trap("Comment not found");
    if (not AdminLib.canModerateContent(accessControlState, contributors, author, comment.author)) {
      Runtime.trap("Cannot delete content authored by an admin: contributors cannot moderate admin content.");
    };
    if (comment.author != author) {
      Runtime.trap("Only the author can delete this comment");
    };
    removeCommentTree(comments, commentVotes, users, id);
  };

  public func votePost(postVotes : Map.Map<(Nat, Principal), Int>, posts : Map.Map<Nat, Types.Post>, users : Map.Map<Principal, UserTypes.User>, postId : Nat, voter : Principal, value : Int) : () {
    if (value != -1 and value != 0 and value != 1) {
      Runtime.trap("Invalid vote value: must be -1, 0, or +1");
    };
    switch (posts.get(postId)) {
      case (?post) {
        if (post.author == voter) {
          Runtime.trap("You cannot vote on your own post");
        };
      };
      case null {};
    };
    let key = (postId, voter);
    switch (postVotes.get(compareVoteKey, key)) {
      case (null) {
        postVotes.add(compareVoteKey, key, value);
        switch (posts.get(postId)) {
          case (?post) {
            posts.add(postId, { post with score = post.score + value });
            UsersLib.adjustKlout(users, post.author, value);
          };
          case null {};
        };
      };
      case (?old) {
        if (old == value) {
          postVotes.remove(compareVoteKey, key);
          switch (posts.get(postId)) {
            case (?post) {
              posts.add(postId, { post with score = post.score - value });
              UsersLib.adjustKlout(users, post.author, -value);
            };
            case null {};
          };
        } else {
          postVotes.add(compareVoteKey, key, value);
          switch (posts.get(postId)) {
            case (?post) {
              posts.add(postId, { post with score = post.score + value - old });
              UsersLib.adjustKlout(users, post.author, value - old);
            };
            case null {};
          };
        };
      };
    };
  };

  public func voteComment(commentVotes : Map.Map<(Nat, Principal), Int>, comments : Map.Map<Nat, Types.Comment>, users : Map.Map<Principal, UserTypes.User>, commentId : Nat, voter : Principal, value : Int) : () {
    if (value != -1 and value != 0 and value != 1) {
      Runtime.trap("Invalid vote value: must be -1, 0, or +1");
    };
    switch (comments.get(commentId)) {
      case (?comment) {
        if (comment.author == voter) {
          Runtime.trap("You cannot vote on your own comment");
        };
      };
      case null {};
    };
    let key = (commentId, voter);
    switch (commentVotes.get(compareVoteKey, key)) {
      case (null) {
        commentVotes.add(compareVoteKey, key, value);
        switch (comments.get(commentId)) {
          case (?comment) {
            comments.add(commentId, { comment with score = comment.score + value });
            UsersLib.adjustKlout(users, comment.author, value);
          };
          case null {};
        };
      };
      case (?old) {
        if (old == value) {
          commentVotes.remove(compareVoteKey, key);
          switch (comments.get(commentId)) {
            case (?comment) {
              comments.add(commentId, { comment with score = comment.score - value });
              UsersLib.adjustKlout(users, comment.author, -value);
            };
            case null {};
          };
        } else {
          commentVotes.add(compareVoteKey, key, value);
          switch (comments.get(commentId)) {
            case (?comment) {
              comments.add(commentId, { comment with score = comment.score + value - old });
              UsersLib.adjustKlout(users, comment.author, value - old);
            };
            case null {};
          };
        };
      };
    };
  };

  func removeVotesFor(votes : Map.Map<(Nat, Principal), Int>, users : Map.Map<Principal, UserTypes.User>, targetId : Nat, author : Principal) {
    let snapshot = votes.toArray();
    votes.clear();
    for ((key, value) in snapshot.values()) {
      if (key.0 == targetId) {
        UsersLib.adjustKlout(users, author, -value);
      } else {
        votes.add(compareVoteKey, key, value);
      };
    };
  };

  func removeCommentsForPost(comments : Map.Map<Nat, Types.Comment>, commentVotes : Map.Map<(Nat, Principal), Int>, users : Map.Map<Principal, UserTypes.User>, postId : Nat) {
    let snapshot = comments.toArray();
    let postCommentIds = snapshot.filter(func ((_, c)) = c.postId == postId).map(func ((cid, _)) = cid);
    for (cid in postCommentIds.values()) {
      removeCommentTree(comments, commentVotes, users, cid);
    };
  };

  func removeCommentTree(comments : Map.Map<Nat, Types.Comment>, commentVotes : Map.Map<(Nat, Principal), Int>, users : Map.Map<Principal, UserTypes.User>, id : Nat) {
    let snapshot = comments.toArray();
    let childIds = snapshot.filter(func ((_, c)) = c.parentId == ?id).map(func ((cid, _)) = cid);
    for (childId in childIds.values()) {
      removeCommentTree(comments, commentVotes, users, childId);
    };
    switch (comments.get(id)) {
      case (?comment) {
        removeVotesFor(commentVotes, users, id, comment.author);
      };
      case null {};
    };
    comments.remove(id);
  };
};
