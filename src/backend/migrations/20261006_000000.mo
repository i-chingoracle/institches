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

  // OldActor must exactly match the NewActor of the previous migration in the
  // chain (20260927_000000.mo).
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
    adminClaimUsed : { var value : Bool };
    accessControlState : AccessControlState;
  };

  type NewActor = OldActor;

  // Re-asserts the canonical admin grants on every upgrade. BOTH canonical
  // admin principals are granted #admin unconditionally, so the grant no longer
  // depends on the already-spent one-time claimAdmin() action. Every other
  // principal keeps its existing role unchanged, except the obsolete admin
  // principal, which is demoted to #user so it no longer carries admin.
  // adminAssigned stays true so the authorization extension's
  // AccessControl.initialize never grants #admin to a first caller — nobody
  // becomes admin merely by signing in.
  public func migration(old : OldActor) : NewActor {
    // The primary canonical admin principal. This must match adminPrincipal()
    // in src/backend/lib/admin.mo.
    let adminPrincipal = Principal.fromText("exhrt-tsx34-xhgpo-foudg-5a3az-t475e-taivg-ozqqf-zugi3-b5hdh-cae");
    // The second canonical admin principal, used on the preview/draft address.
    // This must match previewAdminPrincipal() in src/backend/lib/admin.mo.
    let previewAdminPrincipal = Principal.fromText("53wzf-qgxwp-5oo2i-7iuju-7ceyw-azo7v-ang5y-jqke2-iix2w-osb7h-dqe");
    // The obsolete admin principal. Any #admin entry it still holds is demoted
    // to #user so it no longer carries admin.
    let obsoleteAdminPrincipal = Principal.fromText("jfnp6-eqhbj-4ven4-ubcup-bgo3e-6hfxa-fyxxl-7a6gz-zhqn6-64uk5-oqe");
    let userRoles = Map.empty<Principal, UserRole>();
    for ((pid, role) in old.accessControlState.userRoles.entries()) {
      if (pid == adminPrincipal or pid == previewAdminPrincipal) {
        userRoles.add(pid, #admin);
      } else if (pid == obsoleteAdminPrincipal) {
        userRoles.add(pid, #user);
      } else {
        userRoles.add(pid, role);
      };
    };
    if (userRoles.get(adminPrincipal) == null) {
      userRoles.add(adminPrincipal, #admin);
    };
    if (userRoles.get(previewAdminPrincipal) == null) {
      userRoles.add(previewAdminPrincipal, #admin);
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
      adminClaimUsed = old.adminClaimUsed;
      accessControlState = {
        var adminAssigned = true;
        userRoles;
      };
    };
  };
};
