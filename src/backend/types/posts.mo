import Principal "mo:core/Principal";
import Storage "mo:caffeineai-object-storage/Storage";
import Common "../types/common";

module {
  public type SortMode = Common.SortMode;

  public type PostStatus = { #draft; #published };

  // A single post image: the stored blob, an optional visible caption, and the
  // image's position in the saved order. `position` is the authoritative order
  // key; the list is stored in that order as well.
  public type PostImage = {
    blob : Storage.ExternalBlob;
    caption : ?Text;
    position : Nat;
  };

  // A post is filed under exactly one top-level category (`category`, the
  // category name) and may carry zero or more of that category's tags.
  //
  // `tagIds` holds the ids of the tags applied to this post. Every id must
  // belong to the post's `category`; an unknown or foreign tag id is rejected
  // on create/update. An empty list means the post is untagged.
  public type Post = {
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

  // The single create path. `status` selects whether the new post is saved as
  // a private draft or published immediately; a draft may carry an empty
  // title, body, or category, while a published post must have them.
  //
  // `tagIds` are the optional tags applied to the post; each must belong to
  // `category`. Empty means untagged.
  public type CreatePostInput = {
    title : Text;
    body : Text;
    link : ?Text;
    category : Text;
    tagIds : [Nat];
    status : PostStatus;
    images : [PostImage];
  };

  // `tagIds` replaces the post's tag set; each id must belong to `category`.
  public type UpdatePostInput = {
    title : Text;
    body : Text;
    link : ?Text;
    category : Text;
    tagIds : [Nat];
    status : PostStatus;
    images : [PostImage];
  };

  // `tagIds` are the optional tags applied to the draft; each must belong to
  // `category`. Empty means untagged.
  public type DraftInput = {
    title : Text;
    body : Text;
    link : ?Text;
    category : Text;
    tagIds : [Nat];
    images : [PostImage];
  };

  // The pinned-post reference for one author. The store is keyed by the
  // author's principal and holds the id of that author's single pinned post,
  // so "at most one pinned post per user" is structural: a second pin replaces
  // the first. A post that is deleted or unpublished is removed from the store.
  public type PinnedPost = {
    author : Principal;
    postId : Nat;
  };

  // A comment may carry at most one attached image. `image` is the stored
  // blob, or null when the comment has no image. The single optional field is
  // what enforces the one-image cap: a comment cannot hold more than one.
  public type Comment = {
    id : Nat;
    postId : Nat;
    parentId : ?Nat;
    author : Principal;
    body : Text;
    image : ?Storage.ExternalBlob;
    createdAt : Int;
    score : Int;
  };
};
