import Map "mo:core/Map";
import List "mo:core/List";
import Principal "mo:core/Principal";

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

  type Post = {
    id : Nat;
    author : Principal;
    title : Text;
    body : Text;
    link : ?Text;
    category : Text;
    images : [Blob];
    createdAt : Int;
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

  type OldActor = {
    users : Map.Map<Principal, User>;
    posts : Map.Map<Nat, Post>;
    comments : Map.Map<Nat, Comment>;
    postVotes : Map.Map<(Nat, Principal), Int>;
    commentVotes : Map.Map<(Nat, Principal), Int>;
    categories : Map.Map<Text, Category>;
    ribticklers : List.List<RibTickler>;
    settings : { var value : Settings };
    nextPostId : { var next : Nat };
    nextCommentId : { var next : Nat };
    nextRibTicklerId : { var next : Nat };
    adminResetUsed : { var value : Bool };
    accessControlState : AccessControlState;
  };

  type NewActor = OldActor;

  // Grants #admin to the hardcoded admin principal on the live domain even when
  // that principal already holds a #user role from a prior sign-in. Every other
  // principal keeps its existing role unchanged; no other principal is ever
  // granted #admin. adminAssigned stays true so the authorization extension's
  // AccessControl.initialize never grants #admin to a first caller.
  public func migration(old : OldActor) : NewActor {
    // The single hardcoded admin principal. This must match adminPrincipal() in
    // src/backend/lib/admin.mo. Only this exact principal is ever granted #admin.
    let adminPrincipal = Principal.fromText("jfnp6-eqhbj-4ven4-ubcup-bgo3e-6hfxa-fyxxl-7a6gz-zhqn6-64uk5-oqe");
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
      accessControlState = {
        var adminAssigned = true;
        userRoles;
      };
    };
  };
};
