import Principal "mo:core/Principal";
import Map "mo:core/Map";
import Runtime "mo:core/Runtime";
import Storage "mo:caffeineai-object-storage/Storage";
import AccessControl "mo:caffeineai-authorization/access-control";
import Types "../types/posts";
import CategoryTypes "../types/categories";
import UserTypes "../types/users";
import SettingsTypes "../types/settings";
import ContributorTypes "../types/contributors";
import PostLib "../lib/posts";

mixin (
  accessControlState : AccessControl.AccessControlState,
  users : Map.Map<Principal, UserTypes.User>,
  posts : Map.Map<Nat, Types.Post>,
  tagStore : CategoryTypes.TagStore,
  comments : Map.Map<Nat, Types.Comment>,
  postVotes : Map.Map<(Nat, Principal), Int>,
  commentVotes : Map.Map<(Nat, Principal), Int>,
  pinnedPosts : Map.Map<Principal, Nat>,
  nextPostId : { var next : Nat },
  nextCommentId : { var next : Nat },
  settings : { var value : SettingsTypes.Settings },
  contributors : Map.Map<Principal, ContributorTypes.Contributor>,
) {
  func isRestrictedUser(principal : Principal) : Bool {
    switch (users.get(principal)) {
      case (?u) { u.status == #suspended or u.status == #banned };
      case null { false };
    };
  };

  func isRestricted(caller : Principal) : Bool {
    isRestrictedUser(caller);
  };

  // Clears the caller's pin when it points at `id`, so a post that is deleted
  // or unpublished never stays pinned. A caller with no pin, or a pin on a
  // different post, is left untouched.
  func clearPinIfMatches(author : Principal, id : Nat) {
    switch (pinnedPosts.get(author)) {
      case (?pinnedId) { if (pinnedId == id) { pinnedPosts.remove(author) } };
      case null {};
    };
  };

  public query func getFeed(sort : Types.SortMode) : async [Types.Post] {
    PostLib.sortPosts(
      PostLib.listPosts(posts).filter(func p = not isRestrictedUser(p.author)),
      sort
    )
  };

  public query ({ caller }) func getPost(id : Nat) : async ?Types.Post {
    switch (PostLib.getPost(posts, id)) {
      case (?post) {
        switch (post.status) {
          case (#published) { ?post };
          case (#draft) { if (post.author == caller) { ?post } else { null } };
        };
      };
      case null { null };
    };
  };

  public shared ({ caller }) func createPost(input : Types.CreatePostInput) : async Nat {
    if (not AccessControl.hasPermission(accessControlState, caller, #user)) {
      Runtime.trap("Unauthorized");
    };
    if (isRestricted(caller)) {
      Runtime.trap("Suspended or banned users cannot post");
    };
    let id = nextPostId.next;
    nextPostId.next += 1;
    let _ = PostLib.createPost(posts, tagStore, id, caller, input, settings.value.maxPostLength);
    id
  };

  public query func getComments(postId : Nat) : async [Types.Comment] {
    PostLib.getComments(comments, postId)
  };

  public shared ({ caller }) func addComment(postId : Nat, parentId : ?Nat, body : Text, image : ?Storage.ExternalBlob) : async Nat {
    if (not AccessControl.hasPermission(accessControlState, caller, #user)) {
      Runtime.trap("Unauthorized");
    };
    if (isRestricted(caller)) {
      Runtime.trap("Suspended or banned users cannot comment");
    };
    let post = switch (PostLib.getPost(posts, postId)) {
      case (?p) { p };
      case null { Runtime.trap("Post not found") };
    };
    switch (parentId) {
      case (?pid) {
        let parent = switch (comments.get(pid)) {
          case (?c) { c };
          case null { Runtime.trap("Parent comment not found") };
        };
        if (parent.postId != postId) {
          Runtime.trap("Parent comment does not belong to this post");
        };
      };
      case null {};
    };
    let id = nextCommentId.next;
    nextCommentId.next += 1;
    let _ = PostLib.addComment(comments, id, postId, parentId, caller, body, image);
    posts.add(postId, { post with commentCount = post.commentCount + 1 });
    id
  };

  public shared ({ caller }) func votePost(postId : Nat, value : Int) : async () {
    if (not AccessControl.hasPermission(accessControlState, caller, #user)) {
      Runtime.trap("Unauthorized");
    };
    if (isRestricted(caller)) {
      Runtime.trap("Suspended or banned users cannot vote");
    };
    PostLib.votePost(postVotes, posts, users, postId, caller, value);
  };

  public shared ({ caller }) func voteComment(commentId : Nat, value : Int) : async () {
    if (not AccessControl.hasPermission(accessControlState, caller, #user)) {
      Runtime.trap("Unauthorized");
    };
    if (isRestricted(caller)) {
      Runtime.trap("Suspended or banned users cannot vote");
    };
    PostLib.voteComment(commentVotes, comments, users, commentId, caller, value);
  };

  public query func searchPosts(searchTerm : Text) : async [Types.Post] {
    PostLib.searchPosts(posts, searchTerm).filter(func p = not isRestrictedUser(p.author))
  };

  public query func getPostsByCategory(category : Text) : async [Types.Post] {
    PostLib.listPostsByCategory(posts, category).filter(func p = not isRestrictedUser(p.author))
  };

  public query func getPostsByAuthor(author : Principal) : async [Types.Post] {
    let list = PostLib.listPostsByAuthor(posts, author);
    switch (pinnedPosts.get(author)) {
      case (?pinnedId) {
        switch (list.find(func p = p.id == pinnedId)) {
          case (?pinned) { [pinned].concat(list.filter(func p = p.id != pinnedId)) };
          case null { list };
        };
      };
      case null { list };
    };
  };

  public query func getCommentsByAuthor(author : Principal) : async [Types.Comment] {
    PostLib.listCommentsByAuthor(comments, author)
  };

  public shared ({ caller }) func updatePost(id : Nat, input : Types.UpdatePostInput) : async Types.Post {
    if (not AccessControl.hasPermission(accessControlState, caller, #user)) {
      Runtime.trap("Unauthorized");
    };
    if (isRestricted(caller)) {
      Runtime.trap("Suspended or banned users cannot edit posts");
    };
    let updated = PostLib.updatePost(posts, tagStore, accessControlState, contributors, id, caller, input, settings.value.maxPostLength);
    switch (updated.status) {
      case (#draft) { clearPinIfMatches(caller, id) };
      case (#published) {};
    };
    updated
  };

  public shared ({ caller }) func deleteOwnPost(id : Nat) : async () {
    if (not AccessControl.hasPermission(accessControlState, caller, #user)) {
      Runtime.trap("Unauthorized");
    };
    if (isRestricted(caller)) {
      Runtime.trap("Suspended or banned users cannot delete posts");
    };
    PostLib.deleteOwnPost(posts, postVotes, commentVotes, comments, users, accessControlState, contributors, id, caller);
    clearPinIfMatches(caller, id)
  };

  // Pins one of the caller's own posts to the top of their profile. Only the
  // post's author may pin it; a non-author call is rejected. At most one post
  // per user is pinned: pinning a different post replaces the previous pin.
  // A draft cannot be pinned (only a published post is visible on a profile).
  public shared ({ caller }) func pinPost(id : Nat) : async () {
    if (not AccessControl.hasPermission(accessControlState, caller, #user)) {
      Runtime.trap("Unauthorized");
    };
    if (isRestricted(caller)) {
      Runtime.trap("Suspended or banned users cannot pin posts");
    };
    let post = switch (PostLib.getPost(posts, id)) {
      case (?p) { p };
      case null { Runtime.trap("Post not found") };
    };
    if (post.author != caller) {
      Runtime.trap("Only the author can pin this post");
    };
    switch (post.status) {
      case (#published) {};
      case (#draft) { Runtime.trap("Only a published post can be pinned") };
    };
    // The store is keyed by author, so this replaces any previous pin and
    // leaves exactly one pinned post per user.
    pinnedPosts.add(caller, id);
  };

  // Removes the caller's pinned post, restoring normal profile ordering. A
  // caller with no pinned post is a no-op.
  public shared ({ caller }) func unpinPost() : async () {
    if (not AccessControl.hasPermission(accessControlState, caller, #user)) {
      Runtime.trap("Unauthorized");
    };
    if (isRestricted(caller)) {
      Runtime.trap("Suspended or banned users cannot unpin posts");
    };
    pinnedPosts.remove(caller);
  };

  // Returns the caller's pinned post id, or null when nothing is pinned.
  public query ({ caller }) func getMyPinnedPost() : async ?Nat {
    pinnedPosts.get(caller)
  };

  // Returns the pinned post id for an author, or null when nothing is pinned.
  // Used by the profile page to place the pinned post first.
  public query func getPinnedPost(author : Principal) : async ?Nat {
    pinnedPosts.get(author)
  };

  public shared ({ caller }) func updateComment(commentId : Nat, body : Text) : async Types.Comment {
    if (not AccessControl.hasPermission(accessControlState, caller, #user)) {
      Runtime.trap("Unauthorized");
    };
    if (isRestricted(caller)) {
      Runtime.trap("Suspended or banned users cannot edit comments");
    };
    PostLib.updateComment(comments, accessControlState, contributors, commentId, caller, body)
  };

  public shared ({ caller }) func deleteOwnComment(commentId : Nat) : async () {
    if (not AccessControl.hasPermission(accessControlState, caller, #user)) {
      Runtime.trap("Unauthorized");
    };
    if (isRestricted(caller)) {
      Runtime.trap("Suspended or banned users cannot delete comments");
    };
    PostLib.deleteOwnComment(comments, commentVotes, users, accessControlState, contributors, commentId, caller)
  };
};
