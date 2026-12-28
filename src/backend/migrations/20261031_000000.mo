import Map "mo:core/Map";
import List "mo:core/List";
import Principal "mo:core/Principal";
import Blob "mo:core/Blob";
import Time "mo:core/Time";

// Seeds the preview categories into the (parent, name)-keyed category store so
// the Categories drawer and the post Category picker have data to show. Two
// top-level categories (Afghans, Clothing) are created, each with the same two
// sub-categories (Crochet, Knitting) to exercise sibling-scoped name
// uniqueness. Seeding happens here, in the migration chain, so it runs exactly
// once on the upgrade that introduces it and never from an actor-body statement
// or a pre/postupgrade hook. Every other stable field is carried through
// unchanged, so no existing data is dropped.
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
    createdAt : Int;
    score : Int;
  };

  type Category = {
    name : Text;
    parent : ?Text;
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

  // OldActor must exactly match the NewActor of the previous migration in the
  // chain (20261012_000000.mo).
  type OldActor = {
    users : Map.Map<Principal, User>;
    posts : Map.Map<Nat, Post>;
    comments : Map.Map<Nat, Comment>;
    postVotes : Map.Map<(Nat, Principal), Int>;
    commentVotes : Map.Map<(Nat, Principal), Int>;
    categories : Map.Map<(Text, Text), Category>;
    ribticklers : List.List<RibTickler>;
    settings : { var value : Settings };
    nextPostId : { var next : Nat };
    nextCommentId : { var next : Nat };
    nextRibTicklerId : { var next : Nat };
    adminResetUsed : { var value : Bool };
    adminClaimUsed : { var value : Bool };
    accessControlState : AccessControlState;
    restoreStaging : { var chunks : List.List<Blob>; var receivedBytes : Nat; var expectedBytes : Nat };
  };

  type NewActor = {
    users : Map.Map<Principal, User>;
    posts : Map.Map<Nat, Post>;
    comments : Map.Map<Nat, Comment>;
    postVotes : Map.Map<(Nat, Principal), Int>;
    commentVotes : Map.Map<(Nat, Principal), Int>;
    categories : Map.Map<(Text, Text), Category>;
    ribticklers : List.List<RibTickler>;
    settings : { var value : Settings };
    nextPostId : { var next : Nat };
    nextCommentId : { var next : Nat };
    nextRibTicklerId : { var next : Nat };
    adminResetUsed : { var value : Bool };
    adminClaimUsed : { var value : Bool };
    accessControlState : AccessControlState;
    restoreStaging : { var chunks : List.List<Blob>; var receivedBytes : Nat; var expectedBytes : Nat };
  };

  // Adds the preview categories to the (parent, name)-keyed store. A top-level
  // category keys on the empty string; a sub-category keys on its parent's
  // name. An existing entry is never overwritten, so a category the user
  // already created with the same name is preserved.
  func seedCategories(categories : Map.Map<(Text, Text), Category>) : () {
    let now = Time.now();
    let topLevel = ["Afghans", "Clothing"];
    let subCategories = ["Crochet", "Knitting"];
    for (parentName in topLevel.values()) {
      let parentKey = ("", parentName);
      if (not categories.containsKey(parentKey)) {
        categories.add(parentKey, { name = parentName; parent = null; createdAt = now });
      };
      for (childName in subCategories.values()) {
        let childKey = (parentName, childName);
        if (not categories.containsKey(childKey)) {
          categories.add(childKey, { name = childName; parent = ?parentName; createdAt = now });
        };
      };
    };
  };

  public func migration(old : OldActor) : NewActor {
    seedCategories(old.categories);
    {
      users = old.users;
      posts = old.posts;
      comments = old.comments;
      postVotes = old.postVotes;
      commentVotes = old.commentVotes;
      categories = old.categories;
      ribticklers = old.ribticklers;
      settings = old.settings;
      nextPostId = old.nextPostId;
      nextCommentId = old.nextCommentId;
      nextRibTicklerId = old.nextRibTicklerId;
      adminResetUsed = old.adminResetUsed;
      adminClaimUsed = old.adminClaimUsed;
      accessControlState = old.accessControlState;
      restoreStaging = old.restoreStaging;
    };
  };
};
