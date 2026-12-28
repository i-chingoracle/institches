import Map "mo:core/Map";
import List "mo:core/List";
import Principal "mo:core/Principal";
import Blob "mo:core/Blob";

// Adds an optional `parent` field to every category, introducing the two-level
// category hierarchy. Existing categories have no parent information, so they
// become top-level categories (`parent = null`).
module {
  type UserStatus = { #active; #suspended; #banned };
  type User = {
    id : Principal;
    username : Text;
    avatar : ?Blob;
    joinDate : Int;
    karma : Int;
    status : UserStatus;
  };

  type PostStatus = { #draft; #published };
  type Post = {
    id : Nat;
    author : Principal;
    title : Text;
    body : Text;
    link : ?Text;
    category : Text;
    images : [Blob];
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

  type OldCategory = {
    name : Text;
    createdAt : Int;
  };

  type NewCategory = {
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
  // chain (20261008_000000.mo).
  type OldActor = {
    users : Map.Map<Principal, User>;
    posts : Map.Map<Nat, Post>;
    comments : Map.Map<Nat, Comment>;
    postVotes : Map.Map<(Nat, Principal), Int>;
    commentVotes : Map.Map<(Nat, Principal), Int>;
    categories : Map.Map<Text, OldCategory>;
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
    categories : Map.Map<Text, NewCategory>;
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

  public func migration(old : OldActor) : NewActor {
    {
      users = old.users;
      posts = old.posts;
      comments = old.comments;
      postVotes = old.postVotes;
      commentVotes = old.commentVotes;
      categories = old.categories.map(
        func(_name, c) { { name = c.name; parent = null; createdAt = c.createdAt } }
      );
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
