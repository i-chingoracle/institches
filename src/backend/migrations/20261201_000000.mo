import Map "mo:core/Map";
import List "mo:core/List";
import Principal "mo:core/Principal";
import Blob "mo:core/Blob";

// Adds the per-member, per-conversation unread state: `conversationReads`, keyed
// by (member, conversationId) and holding the id of the newest message that
// member has seen in that conversation. It starts empty on upgrade, so messages
// that existed before this change never show as unread. Every other stable
// field is carried through unchanged.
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
  // chain (20261130_000000.mo).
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
  };

  type NewActor = {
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

  public func migration(old : OldActor) : NewActor {
    {
      users = old.users;
      posts = old.posts;
      comments = old.comments;
      postVotes = old.postVotes;
      commentVotes = old.commentVotes;
      pinnedPosts = old.pinnedPosts;
      categories = old.categories;
      ribticklers = old.ribticklers;
      aboutDocument = old.aboutDocument;
      settings = old.settings;
      nextPostId = old.nextPostId;
      nextCommentId = old.nextCommentId;
      nextRibTicklerId = old.nextRibTicklerId;
      adminResetUsed = old.adminResetUsed;
      adminClaimUsed = old.adminClaimUsed;
      accessControlState = old.accessControlState;
      restoreStaging = old.restoreStaging;
      contributors = old.contributors;
      conversations = old.conversations;
      messages = old.messages;
      conversationByPair = old.conversationByPair;
      nextConversationId = old.nextConversationId;
      nextMessageId = old.nextMessageId;
      conversationReads = Map.empty();
    };
  };
};
