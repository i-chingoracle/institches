import Map "mo:core/Map";
import List "mo:core/List";
import Principal "mo:core/Principal";
import Blob "mo:core/Blob";

// Replaces the About page's ordered block list with one continuous rich-text
// document. The old stable field `aboutBlocks : List.List<AboutBlock>` is
// converted into `aboutDocument : { var value : List.List<AboutNode> }` so
// existing About content survives the upgrade:
//   - a text block's elements become paragraph/heading/bullets nodes, in order;
//   - an image block becomes one #image node;
//   - a video block becomes one #video node.
// All other stable fields are carried through unchanged.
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

  // Old About block types, inlined (migrations may not import project modules).
  type InlineSpan = {
    text : Text;
    bold : Bool;
    italic : Bool;
    link : ?Text;
  };
  type TextElement = {
    #paragraph : [InlineSpan];
    #heading : { level : Nat; spans : [InlineSpan] };
    #bullets : [[InlineSpan]];
  };
  type ImageBlock = {
    blob : Blob;
    caption : ?Text;
    alt : ?Text;
  };
  type VideoBlock = {
    videoId : Text;
    title : ?Text;
  };
  type AboutBlock = {
    #text : [TextElement];
    #image : ImageBlock;
    #video : VideoBlock;
  };

  // New About document node types, inlined.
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

  // OldActor must exactly match the NewActor of the previous migration in the
  // chain (20261129_120000.mo).
  type OldActor = {
    users : Map.Map<Principal, User>;
    posts : Map.Map<Nat, Post>;
    comments : Map.Map<Nat, Comment>;
    postVotes : Map.Map<(Nat, Principal), Int>;
    commentVotes : Map.Map<(Nat, Principal), Int>;
    pinnedPosts : Map.Map<Principal, Nat>;
    categories : Map.Map<(Text, Text), Category>;
    ribticklers : List.List<RibTickler>;
    aboutBlocks : List.List<AboutBlock>;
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
  };

  // Converts one old About block into zero or more document nodes, preserving
  // order. A text block's elements map one-to-one onto paragraph/heading/
  // bullets nodes; image and video blocks map onto their matching node.
  func blockToNodes(block : AboutBlock, out : List.List<AboutNode>) {
    switch (block) {
      case (#text(elements)) {
        for (element in elements.values()) {
          switch (element) {
            case (#paragraph(spans)) { out.add(#paragraph(spans)) };
            case (#heading(h)) { out.add(#heading({ level = h.level; spans = h.spans })) };
            case (#bullets(items)) { out.add(#bullets(items)) };
          };
        };
      };
      case (#image(img)) {
        out.add(#image({ blob = img.blob; caption = img.caption; alt = img.alt }));
      };
      case (#video(vid)) {
        out.add(#video({ videoId = vid.videoId; title = vid.title }));
      };
    };
  };

  public func migration(old : OldActor) : NewActor {
    let document = List.empty<AboutNode>();
    for (block in old.aboutBlocks.values()) {
      blockToNodes(block, document);
    };
    {
      users = old.users;
      posts = old.posts;
      comments = old.comments;
      postVotes = old.postVotes;
      commentVotes = old.commentVotes;
      pinnedPosts = old.pinnedPosts;
      categories = old.categories;
      ribticklers = old.ribticklers;
      aboutDocument = { var value = document };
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
