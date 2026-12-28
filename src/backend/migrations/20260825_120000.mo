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

  type OldActor = {};

  type NewActor = {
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
  };

  public func migration(old : OldActor) : NewActor {
    {
      users = Map.empty();
      posts = Map.empty();
      comments = Map.empty();
      postVotes = Map.empty();
      commentVotes = Map.empty();
      categories = Map.empty();
      ribticklers = List.empty();
      settings = { var value = { siteName = "InStitches"; defaultSort = #new; maxPostLength = 10000 } };
      nextPostId = { var next = 0 };
      nextCommentId = { var next = 0 };
      nextRibTicklerId = { var next = 0 };
    };
  };
};
