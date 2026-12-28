import Map "mo:core/Map";
import List "mo:core/List";
import Principal "mo:core/Principal";
import Blob "mo:core/Blob";
import Text "mo:core/Text";

// Converts the retired two-level category hierarchy into the category-plus-tags
// model. Every existing sub-category (a category row with `parent = ?p`) becomes
// a tag under its parent category `p`, with a fresh unique tag id and the
// sub-category's name and createdAt. Every post whose `category` names that
// sub-category gets the new tag's id in `tagIds` and its `category` rewritten to
// the parent category name, so no post moves to a different top-level category
// and nothing is lost. The sub-category rows are removed, leaving only top-level
// categories. The new stable tag store and tag-id counter are initialized, and
// every other stable field is carried through unchanged. The canonical admin
// grant is re-asserted so it survives the upgrade.
module {
  type UserStatus = { #active; #suspended; #banned };
  type User = {
    id : Principal;
    username : Text;
    avatar : ?Blob;
    joinDate : Int;
    klout : Int;
    status : UserStatus;
  };

  type PostStatus = { #draft; #published };
  type PostImage = {
    blob : Blob;
    caption : ?Text;
    position : Nat;
  };
  type Post = {
    id : Nat;
    author : Principal;
    title : Text;
    body : Text;
    link : ?Text;
    category : Text;
    images : [PostImage];
    createdAt : Int;
    updatedAt : Int;
    status : PostStatus;
    score : Int;
    commentCount : Nat;
  };

  type Comment = {
    id : Nat;
    postId : Nat;
    parentId : ?Nat;
    author : Principal;
    body : Text;
    image : ?Blob;
    createdAt : Int;
    score : Int;
  };

  type Category = {
    name : Text;
    parent : ?Text;
    createdAt : Int;
  };

  type Tag = {
    id : Nat;
    name : Text;
    createdAt : Int;
  };

  type RibTickler = {
    id : Nat;
    image : Blob;
    createdAt : Int;
  };

  type SortMode = { #hot; #new; #top };
  type Settings = {
    siteName : Text;
    defaultSort : SortMode;
    maxPostLength : Nat;
  };

  type UserRole = { #admin; #user; #guest };
  type AccessControlState = {
    var adminAssigned : Bool;
    userRoles : Map.Map<Principal, UserRole>;
  };

  type InlineSpan = {
    text : Text;
    bold : Bool;
    italic : Bool;
    link : ?Text;
  };
  type HeadingNode = {
    level : Nat;
    spans : [InlineSpan];
  };
  type ImageNode = {
    blob : Blob;
    caption : ?Text;
    alt : ?Text;
  };
  type VideoNode = {
    videoId : Text;
    title : ?Text;
  };
  type AboutNode = {
    #paragraph : [InlineSpan];
    #heading : HeadingNode;
    #bullets : [[InlineSpan]];
    #image : ImageNode;
    #video : VideoNode;
  };

  type Contributor = {
    principal : Principal;
    addedAt : Int;
  };

  type Conversation = {
    id : Nat;
    participants : [Principal];
    createdAt : Int;
    lastMessageAt : Int;
  };

  type Message = {
    id : Nat;
    conversationId : Nat;
    sender : Principal;
    recipient : Principal;
    body : Text;
    createdAt : Int;
  };

  // OldActor must exactly match the NewActor of the previous migration in the
  // chain (20261202_000000.mo).
  type OldActor = {
    users : Map.Map<Principal, User>;
    posts : Map.Map<Nat, Post>;
    comments : Map.Map<Nat, Comment>;
    postVotes : Map.Map<(Nat, Principal), Int>;
    commentVotes : Map.Map<(Nat, Principal), Int>;
    pinnedPosts : Map.Map<Principal, Nat>;
    categories : Map.Map<(Text, Text), Category>;
    ribticklers : List.List<RibTickler>;
    aboutDocument : { var value : List.List<AboutNode> };
    settings : { var value : Settings };
    nextPostId : { var next : Nat };
    nextCommentId : { var next : Nat };
    nextRibTicklerId : { var next : Nat };
    adminResetUsed : { var value : Bool };
    adminClaimUsed : { var value : Bool };
    accessControlState : AccessControlState;
    restoreStaging : { var chunks : List.List<Blob>; var receivedBytes : Nat; var expectedBytes : Nat };
    contributors : Map.Map<Principal, Contributor>;
    conversations : Map.Map<Nat, Conversation>;
    messages : Map.Map<Nat, Message>;
    conversationByPair : Map.Map<(Principal, Principal), Nat>;
    nextConversationId : { var next : Nat };
    nextMessageId : { var next : Nat };
    conversationReads : Map.Map<(Principal, Nat), Nat>;
  };

  type NewPost = {
    id : Nat;
    author : Principal;
    title : Text;
    body : Text;
    link : ?Text;
    category : Text;
    tagIds : [Nat];
    images : [PostImage];
    createdAt : Int;
    updatedAt : Int;
    status : PostStatus;
    score : Int;
    commentCount : Nat;
  };

  type NewActor = {
    users : Map.Map<Principal, User>;
    posts : Map.Map<Nat, NewPost>;
    comments : Map.Map<Nat, Comment>;
    postVotes : Map.Map<(Nat, Principal), Int>;
    commentVotes : Map.Map<(Nat, Principal), Int>;
    pinnedPosts : Map.Map<Principal, Nat>;
    categories : Map.Map<(Text, Text), Category>;
    tagStore : Map.Map<Text, [Tag]>;
    ribticklers : List.List<RibTickler>;
    aboutDocument : { var value : List.List<AboutNode> };
    settings : { var value : Settings };
    nextPostId : { var next : Nat };
    nextCommentId : { var next : Nat };
    nextRibTicklerId : { var next : Nat };
    nextTagId : { var next : Nat };
    adminResetUsed : { var value : Bool };
    adminClaimUsed : { var value : Bool };
    accessControlState : AccessControlState;
    restoreStaging : { var chunks : List.List<Blob>; var receivedBytes : Nat; var expectedBytes : Nat };
    contributors : Map.Map<Principal, Contributor>;
    conversations : Map.Map<Nat, Conversation>;
    messages : Map.Map<Nat, Message>;
    conversationByPair : Map.Map<(Principal, Principal), Nat>;
    nextConversationId : { var next : Nat };
    nextMessageId : { var next : Nat };
    conversationReads : Map.Map<(Principal, Nat), Nat>;
  };

  public func migration(old : OldActor) : NewActor {
    // Build the tag store and a sub-category-name -> (parent, tagId) index.
    // Each sub-category row (parent = ?p) becomes a tag under p. Tag ids are
    // assigned sequentially from 1, app-wide unique.
    let tagStore = Map.empty<Text, [Tag]>();
    // Maps a sub-category name to the (parent, tagId) it became. A sub-category
    // name may repeat under different parents, so the value is a list of
    // (parent, tagId) candidates; a post is matched by its category name and
    // resolved to the parent whose sub-category it named.
    let subTagIndex = Map.empty<Text, [(Text, Nat)]>();
    var nextId : Nat = 1;

    // First pass: create a tag for every sub-category, grouped by parent.
    for ((_key, category) in old.categories.entries()) {
      switch (category.parent) {
        case (?parentName) {
          let tag : Tag = {
            id = nextId;
            name = category.name;
            createdAt = category.createdAt;
          };
          nextId += 1;
          let existingTags = tagStore.get(parentName) ?? [];
          tagStore.add(parentName, existingTags.concat([tag]));
          let existingIndex = subTagIndex.get(category.name) ?? [];
          subTagIndex.add(category.name, existingIndex.concat([(parentName, tag.id)]));
        };
        case null {};
      };
    };

    // Second pass: rewrite posts. A post whose category names a sub-category is
    // re-filed under that sub-category's parent and carries the new tag id. A
    // post already in a top-level category is left as-is (untagged).
    let posts = old.posts.map<Nat, Post, NewPost>(
      func(_, post) {
        switch (subTagIndex.get(post.category)) {
          case (?candidates) {
            // Prefer the candidate whose parent is a real top-level category.
            // With a single candidate (the common case) this is unambiguous.
            let chosen = switch (candidates.find(func ((parentName, _)) = isTopLevel(old.categories, parentName))) {
              case (?c) { c };
              case null { candidates[0] };
            };
            let (parentName, tagId) = chosen;
            {
              post with
              category = parentName;
              tagIds = [tagId];
            };
          };
          case null {
            { post with tagIds = [] };
          };
        };
      }
    );

    // Third pass: keep only top-level category rows.
    let categories = Map.empty<(Text, Text), Category>();
    for ((key, category) in old.categories.entries()) {
      switch (category.parent) {
        case null { categories.add(key, category) };
        case (?_) {};
      };
    };

    // Re-assert the canonical admin grant so it survives the upgrade. This must
    // match adminPrincipal() in src/backend/lib/admin.mo.
    let adminPrincipal = Principal.fromText("exhrt-tsx34-xhgpo-foudg-5a3az-t475e-taivg-ozqqf-zugi3-b5hdh-cae");
    let userRoles = Map.empty<Principal, UserRole>();
    for ((pid, role) in old.accessControlState.userRoles.entries()) {
      if (pid == adminPrincipal) {
        userRoles.add(pid, #admin);
      } else {
        userRoles.add(pid, role);
      };
    };
    if (userRoles.get(adminPrincipal) == null) {
      userRoles.add(adminPrincipal, #admin);
    };

    {
      users = old.users;
      posts;
      comments = old.comments;
      postVotes = old.postVotes;
      commentVotes = old.commentVotes;
      pinnedPosts = old.pinnedPosts;
      categories;
      tagStore;
      ribticklers = old.ribticklers;
      aboutDocument = old.aboutDocument;
      settings = old.settings;
      nextPostId = old.nextPostId;
      nextCommentId = old.nextCommentId;
      nextRibTicklerId = old.nextRibTicklerId;
      nextTagId = { var next = nextId };
      adminResetUsed = old.adminResetUsed;
      adminClaimUsed = old.adminClaimUsed;
      accessControlState = {
        var adminAssigned = true;
        userRoles;
      };
      restoreStaging = old.restoreStaging;
      contributors = old.contributors;
      conversations = old.conversations;
      messages = old.messages;
      conversationByPair = old.conversationByPair;
      nextConversationId = old.nextConversationId;
      nextMessageId = old.nextMessageId;
      conversationReads = old.conversationReads;
    };
  };

  // True when `name` is a top-level category (parent = null) in the old map.
  // Top-level categories are keyed as ("", name).
  func isTopLevel(categories : Map.Map<(Text, Text), Category>, name : Text) : Bool {
    switch (categories.get(("", name))) {
      case (?_) { true };
      case null { false };
    };
  };
};
