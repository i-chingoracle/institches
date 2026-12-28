import Map "mo:core/Map";
import List "mo:core/List";
import Principal "mo:core/Principal";
import Blob "mo:core/Blob";

// Converts each post's stored images from a bare list of blobs to a list of
// image records that carry the blob, an optional caption, and the image's
// position in the saved order. Every existing image keeps its blob, gets an
// empty caption, and receives its current list index as its position. The
// Post record shape changes, so this is not stable-compatible and needs an
// explicit migration.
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

  // Old post shape: images is a bare list of blobs.
  type OldPost = {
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

  // New post shape: images is a list of image records.
  type PostImage = {
    blob : Blob;
    caption : ?Text;
    position : Nat;
  };

  type NewPost = {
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
  // chain (20261010_000000.mo).
  type OldActor = {
    users : Map.Map<Principal, User>;
    posts : Map.Map<Nat, OldPost>;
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
    restoreStaging : { var chunks : List.List<Blob>; var receivedBytes : Nat; var expectedBytes : Nat };
  };

  type NewActor = {
    users : Map.Map<Principal, User>;
    posts : Map.Map<Nat, NewPost>;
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
    restoreStaging : { var chunks : List.List<Blob>; var receivedBytes : Nat; var expectedBytes : Nat };
  };

  func migrateImages(images : [Blob]) : [PostImage] {
    var position = 0;
    images.map(
      func(blob) {
        let image : PostImage = { blob; caption = null; position };
        position += 1;
        image;
      }
    );
  };

  public func migration(old : OldActor) : NewActor {
    {
      users = old.users;
      posts = old.posts.map(
        func(_id, p) {
          {
            id = p.id;
            author = p.author;
            title = p.title;
            body = p.body;
            link = p.link;
            category = p.category;
            images = migrateImages(p.images);
            createdAt = p.createdAt;
            updatedAt = p.updatedAt;
            status = p.status;
            score = p.score;
            commentCount = p.commentCount;
          };
        }
      );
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
