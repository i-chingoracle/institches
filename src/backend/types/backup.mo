import Principal "mo:core/Principal";
import Storage "mo:caffeineai-object-storage/Storage";
import Common "../types/common";
import AboutTypes "../types/about";

// Backup & Restore domain types.
//
// The export document is a single JSON document (serialized by the frontend
// from the typed `BackupDocument` returned by `exportBackup`). It carries a
// format version, the export timestamp, and one array per record type. The
// restore path parses it tolerantly: unknown fields are ignored, missing
// optional fields are tolerated, and repeated record IDs are de-duplicated.
module {
  // Bump when the on-disk JSON shape changes incompatibly.
  //
  // Version 2: the About page is one rich-text document. Each `about` entry is
  // now a single `AboutRecord` whose `nodes` field carries the JSON-encoded
  // `[AboutNode]` document. Version 1 files (a list of flat text/image/video
  // blocks) are still accepted on restore and converted to a document; see
  // `AboutRecord` and `RestoreError` below.
  public let FORMAT_VERSION : Nat = 2;
  // The oldest format version the restore path still accepts. A version-1 file
  // (block list) restores by converting its blocks into document nodes.
  public let MIN_SUPPORTED_VERSION : Nat = 1;

  // Chunked upload: a backup larger than CHUNK_THRESHOLD_BYTES is uploaded in
  // CHUNK_SIZE_BYTES chunks, in sequence, then committed. A file at or below
  // the threshold may be sent in a single chunk.
  public let CHUNK_SIZE_BYTES : Nat = 262144; // 256 KiB
  public let CHUNK_THRESHOLD_BYTES : Nat = 262144; // 256 KiB

  // Batched commit: the commit step stages and commits records in bounded
  // batches so no single message exceeds the canister instruction limit.
  public let COMMIT_BATCH_SIZE : Nat = 100;

  // A single record type's array in the export document. `records` is the
  // JSON-encoded array of that record type; the frontend serializes the typed
  // arrays below into it and the restore path decodes it tolerantly.
  public type BackupSection = {
    name : Text;
    records : Text;
  };

  // The complete app content, as returned by the admin-only export query.
  // The frontend serializes this to the downloadable `.json` file.
  public type BackupDocument = {
    version : Nat;
    exportedAt : Common.Timestamp;
    users : [UserRecord];
    posts : [PostRecord];
    comments : [CommentRecord];
    postVotes : [VoteRecord];
    commentVotes : [VoteRecord];
    categories : [CategoryRecord];
    ribticklers : [RibTicklerRecord];
    // The per-author pinned-post references. Absent in an older file means no
    // pins; a file without this section restores with no pins.
    pinnedPosts : [PinnedPostRecord];
    // The About page content as one rich-text document. In a version-2 file
    // this is a single-element array holding one `AboutRecord` whose `nodes`
    // field carries the whole document. In a version-1 file it is the old
    // ordered list of flat text/image/video blocks, which restore converts into
    // document nodes. Absent in an older file means an empty About page.
    about : [AboutRecord];
    // The contributor list: principals with full admin access identical to the
    // canonical admin. Absent in an older file means no contributors.
    contributors : [ContributorRecord];
    settings : ?SettingsRecord;
    // Direct-message conversations. Absent in an older file means no
    // conversations. Appended after `settings` so every existing field keeps
    // its position.
    conversations : [ConversationRecord];
    // Direct-message messages. Absent in an older file means no messages.
    // Appended after `conversations`.
    messages : [MessageRecord];
  };

  public type UserRecord = {
    id : Principal;
    username : Text;
    avatar : ?Storage.ExternalBlob;
    joinDate : Common.Timestamp;
    klout : Int;
    status : UserStatus;
    // The optional Profile Description. Absent in an older file means empty.
    // Appended after `status` so every existing field keeps its position.
    description : Text;
  };

  public type UserStatus = { #active; #suspended; #banned };

  public type PostRecord = {
    id : Nat;
    author : Principal;
    title : Text;
    body : Text;
    link : ?Text;
    category : Text;
    // The ids of the tags applied to this post. Absent in an older file means
    // the post is untagged. Appended after `category` so every existing field
    // keeps its position.
    tagIds : [Nat];
    images : [Storage.ExternalBlob];
    createdAt : Common.Timestamp;
    updatedAt : Common.Timestamp;
    status : PostStatus;
    score : Int;
    commentCount : Nat;
  };

  public type PostStatus = { #draft; #published };

  public type CommentRecord = {
    id : Nat;
    postId : Nat;
    parentId : ?Nat;
    author : Principal;
    body : Text;
    // Optional single attached image; absent in an older file means no image.
    image : ?Storage.ExternalBlob;
    createdAt : Common.Timestamp;
    score : Int;
  };

  public type VoteRecord = {
    targetId : Nat;
    voter : Principal;
    vote : Int;
  };

  public type CategoryRecord = {
    name : Text;
    // Optional parent category name; `null` (or absent in an older file) means
    // a top-level category. After the category-tags migration every category is
    // top-level, so this is always `null` in a current export.
    parent : ?Text;
    createdAt : Common.Timestamp;
    // The tags defined under this category. Absent in an older file means the
    // category has no tags. Appended after `createdAt` so every existing field
    // keeps its position.
    tags : [TagRecord];
  };

  // One tag under a category in the export document. `id` is the tag's stable
  // identity and `name` its display name. Restore re-applies tags by id so a
  // post's `tagIds` resolve to the same tags; a tag id referenced by a post but
  // absent from its category's `tags` is dropped (the post restores untagged
  // for that id).
  public type TagRecord = {
    id : Nat;
    name : Text;
    createdAt : Common.Timestamp;
  };

  public type RibTicklerRecord = {
    id : Nat;
    image : Storage.ExternalBlob;
    createdAt : Common.Timestamp;
  };

  // One author's pinned-post reference: the author principal and the id of
  // their single pinned post. At most one record per author.
  public type PinnedPostRecord = {
    author : Principal;
    postId : Nat;
  };

  // One About entry in the export document.
  //
  // Version 2 (current): the About page is one rich-text document, exported as
  // a single `AboutRecord` with `kind = "document"` and the whole ordered
  // `[AboutNode]` document JSON-encoded in `nodes`. The legacy per-block fields
  // (`position`, `elements`, `blob`, `caption`, `alt`, `videoId`, `title`) are
  // empty/absent in a version-2 record.
  //
  // Version 1 (legacy, still accepted on restore): the About page was an
  // ordered list of blocks, each exported as one `AboutRecord` with `kind` of
  // `"text"`, `"image"`, or `"video"` and the payload in the legacy fields. The
  // restore path converts each legacy block into a document node, in `position`
  // order, so a version-1 file restores into the new document model without
  // data loss.
  //
  // IMPORTANT: the image blob field is named `blob`, NOT `image`/`images`/
  // `avatar`. The restore parser's `isBlobField` heuristic base64-decodes any
  // field literally named `image`, `images`, or `avatar`; naming this field
  // `blob` keeps it a plain base64 string that the About extractor decodes
  // explicitly, so the heuristic never misinterprets it. In a version-2 record
  // the image blobs live inside the JSON-encoded `nodes` document, so `blob`
  // stays empty.
  public type AboutRecord = {
    // The record kind: "document" (version 2) or "text"/"image"/"video"
    // (version 1 legacy block).
    kind : Text;
    // Version 2 payload: the JSON-encoded `[AboutNode]` document. Empty for a
    // version-1 legacy block.
    nodes : Text;
    // Version 1 legacy: the block's position in the ordered list (0-based).
    // Restored blocks are sorted by this value.
    position : Nat;
    // Version 1 legacy text block: the JSON-encoded `[TextElement]` array.
    elements : Text;
    // Version 1 legacy image block: the object-storage blob reference,
    // base64-encoded.
    blob : Text;
    // Version 1 legacy image block: optional caption.
    caption : ?Text;
    // Version 1 legacy image block: optional alt text.
    alt : ?Text;
    // Version 1 legacy video block: the YouTube video id.
    videoId : Text;
    // Version 1 legacy video block: optional title.
    title : ?Text;
  };

  public type SettingsRecord = {
    siteName : Text;
    defaultSort : Common.SortMode;
    maxPostLength : Nat;
  };

  // One contributor entry in the export document: the contributor principal and
  // the time it was added. Restore replaces the contributor list with the file's
  // entries and re-syncs the role map so each restored contributor holds #admin.
  public type ContributorRecord = {
    principal : Principal;
    addedAt : Common.Timestamp;
  };

  // One direct-message conversation in the export document. `participants`
  // always holds exactly two principals in canonical order, so a pair maps to
  // one thread.
  public type ConversationRecord = {
    id : Nat;
    participants : [Principal];
    createdAt : Common.Timestamp;
    lastMessageAt : Common.Timestamp;
  };

  // One direct message in the export document.
  public type MessageRecord = {
    id : Nat;
    conversationId : Nat;
    sender : Principal;
    recipient : Principal;
    body : Text;
    createdAt : Common.Timestamp;
  };

  // The specific reason a restore failed. The frontend shows the matching
  // message; a generic error is never returned.
  public type RestoreError = {
    #notAdmin;
    #noUploadInProgress;
    #chunkOutOfOrder : { expected : Nat; received : Nat };
    #chunkTooLarge : { size : Nat; max : Nat };
    #uploadIncomplete : { received : Nat; expected : Nat };
    #invalidJson : Text;
    // `supported` is the current FORMAT_VERSION; `minSupported` is the oldest
    // version still accepted (MIN_SUPPORTED_VERSION). A version-1 file is
    // accepted and converted; a version below `minSupported` or above
    // `supported` is rejected.
    #unsupportedVersion : { found : Nat; supported : Nat; minSupported : Nat };
    #emptyBackup;
    #commitFailed : Text;
  };

  // The result of a restore commit. `#ok` reports how many records of each
  // type were written; `#err` carries the specific failure reason.
  public type RestoreResult = {
    #ok : RestoreSummary;
    #err : RestoreError;
  };

  // The counts reported by a successful restore. The shape is unchanged from
  // before the pin feature: the pinned-post references are restored alongside
  // the other content but are not reported as a separate count, so the summary
  // stays byte-compatible with the existing backup/restore format.
  //
  // `about` reports how many About nodes were restored (a version-1 block list
  // is converted to nodes, so the count is the resulting node count). It is
  // appended after `settings` so every existing field keeps its position; an
  // older frontend that ignores the new field still reads the rest of the
  // summary.
  public type RestoreSummary = {
    users : Nat;
    posts : Nat;
    comments : Nat;
    postVotes : Nat;
    commentVotes : Nat;
    categories : Nat;
    ribticklers : Nat;
    settings : Bool;
    about : Nat;
    // How many contributors were restored. Appended after `about` so every
    // existing field keeps its position.
    contributors : Nat;
    // How many direct-message conversations were restored. Appended after
    // `contributors` so every existing field keeps its position.
    conversations : Nat;
    // How many direct messages were restored. Appended after `conversations`.
    messages : Nat;
  };

  // Progress of an in-flight chunked upload, so the frontend can drive the
  // next chunk and show progress.
  public type UploadStatus = {
    receivedChunks : Nat;
    receivedBytes : Nat;
    complete : Bool;
  };
};
