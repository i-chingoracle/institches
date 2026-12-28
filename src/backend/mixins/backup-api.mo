import Principal "mo:core/Principal";
import Map "mo:core/Map";
import List "mo:core/List";
import Blob "mo:core/Blob";
import Runtime "mo:core/Runtime";
import AccessControl "mo:caffeineai-authorization/access-control";
import UserTypes "../types/users";
import PostTypes "../types/posts";
import CategoryTypes "../types/categories";
import RibTicklerTypes "../types/ribtickler";
import SettingsTypes "../types/settings";
import AboutTypes "../types/about";
import ContributorTypes "../types/contributors";
import MessageTypes "../types/messages";
import BackupTypes "../types/backup";
import BackupLib "../lib/backup";
import AdminLib "../lib/admin";

// Admin-only Backup & Restore API.
//
// Every endpoint is gated through AdminLib.isCallerAdmin, the same check used
// by mixins/admin-api.mo. The export query returns the complete app content
// plus the export timestamp. The restore path is chunked: `beginRestore`
// starts an upload, `uploadChunk` stages one 256 KiB chunk in sequence, and
// `commitRestore` streams the staged chunks through an iterative parser and
// writes each record as it is parsed. On any failure the current content is
// left unchanged and the specific reason is returned.
mixin (
  accessControlState : AccessControl.AccessControlState,
  users : Map.Map<Principal, UserTypes.User>,
  posts : Map.Map<Nat, PostTypes.Post>,
  comments : Map.Map<Nat, PostTypes.Comment>,
  postVotes : Map.Map<(Nat, Principal), Int>,
  commentVotes : Map.Map<(Nat, Principal), Int>,
  categories : Map.Map<CategoryTypes.CategoryKey, CategoryTypes.Category>,
  tagStore : CategoryTypes.TagStore,
  ribticklers : List.List<RibTicklerTypes.RibTickler>,
  pinnedPosts : Map.Map<Principal, Nat>,
  aboutDocument : { var value : List.List<AboutTypes.AboutNode> },
  contributors : Map.Map<Principal, ContributorTypes.Contributor>,
  settings : { var value : SettingsTypes.Settings },
  nextPostId : { var next : Nat },
  nextCommentId : { var next : Nat },
  nextRibTicklerId : { var next : Nat },
  nextTagId : { var next : Nat },
  conversations : Map.Map<Nat, MessageTypes.Conversation>,
  messages : Map.Map<Nat, MessageTypes.Message>,
  conversationByPair : Map.Map<(Principal, Principal), Nat>,
  nextConversationId : { var next : Nat },
  nextMessageId : { var next : Nat },
  restoreStaging : { var chunks : List.List<Blob>; var receivedBytes : Nat; var expectedBytes : Nat },
) {
  // Admin gate. Mirrors admin-api.mo's requireAdmin: AdminLib.isCallerAdmin
  // accepts a canonical admin principal directly and any caller holding #admin
  // in the role map, and widens access to no one else.
  func requireBackupAdmin(caller : Principal) {
    if (not AdminLib.isCallerAdmin(accessControlState, contributors, caller)) {
      Runtime.trap("Unauthorized: admin only");
    };
  };

  // Admin-only export of the complete app content plus the export timestamp.
  // The frontend serializes the returned document to the downloadable `.json`
  // file. A query: it reads state and never mutates it.
  public query ({ caller }) func exportBackup() : async BackupTypes.BackupDocument {
    requireBackupAdmin(caller);
    BackupLib.buildDocument(users, posts, comments, postVotes, commentVotes, categories, tagStore, ribticklers, pinnedPosts, aboutDocument, contributors, settings.value, conversations, messages);
  };

  // Starts a chunked restore upload. `totalBytes` is the real byte size of the
  // file, used to route the upload and to validate completeness at commit.
  public shared ({ caller }) func beginRestore(totalBytes : Nat) : async () {
    requireBackupAdmin(caller);
    restoreStaging.chunks.clear();
    restoreStaging.receivedBytes := 0;
    restoreStaging.expectedBytes := totalBytes;
  };

  // Stages one chunk of the upload. Chunks must arrive in order; the first
  // chunk is index 0. A chunk larger than CHUNK_SIZE_BYTES is rejected.
  public shared ({ caller }) func uploadChunk(index : Nat, data : Blob) : async BackupTypes.UploadStatus {
    requireBackupAdmin(caller);
    let size = data.size();
    if (size > BackupTypes.CHUNK_SIZE_BYTES) {
      Runtime.trap("Chunk exceeds the maximum chunk size");
    };
    let expected = restoreStaging.chunks.size();
    if (index != expected) {
      Runtime.trap("Chunk out of order");
    };
    restoreStaging.chunks.add(data);
    restoreStaging.receivedBytes += size;
    {
      receivedChunks = restoreStaging.chunks.size();
      receivedBytes = restoreStaging.receivedBytes;
      complete = restoreStaging.receivedBytes >= restoreStaging.expectedBytes;
    };
  };

  // Parses the staged bytes and writes all records in bounded batches. On any
  // failure the current content is left unchanged and the specific reason is
  // returned.
  public shared ({ caller }) func commitRestore() : async BackupTypes.RestoreResult {
    requireBackupAdmin(caller);
    if (restoreStaging.chunks.size() == 0) {
      return #err(#noUploadInProgress);
    };
    if (restoreStaging.receivedBytes < restoreStaging.expectedBytes) {
      return #err(#uploadIncomplete({ received = restoreStaging.receivedBytes; expected = restoreStaging.expectedBytes }));
    };
    // The staged chunks are handed to the parser as-is: it streams UTF-8
    // characters directly from them, so the whole file is never concatenated
    // into one Blob, decoded to one Text, or expanded to one [Char] array.
    let result = BackupLib.parseAndCommit(restoreStaging.chunks, users, posts, comments, postVotes, commentVotes, categories, tagStore, ribticklers, pinnedPosts, aboutDocument, contributors, accessControlState, settings, nextPostId, nextCommentId, nextRibTicklerId, nextTagId, conversations, messages, conversationByPair, nextConversationId, nextMessageId);
    // Clear the staging buffer on success so a re-commit cannot replay the same
    // file. On failure the staged bytes are kept so the admin can retry.
    switch (result) {
      case (#ok(_)) {
        restoreStaging.chunks.clear();
        restoreStaging.receivedBytes := 0;
        restoreStaging.expectedBytes := 0;
      };
      case (#err(_)) {};
    };
    result;
  };

  // Reports the progress of the in-flight chunked upload.
  public query ({ caller }) func getRestoreStatus() : async BackupTypes.UploadStatus {
    requireBackupAdmin(caller);
    {
      receivedChunks = restoreStaging.chunks.size();
      receivedBytes = restoreStaging.receivedBytes;
      complete = restoreStaging.receivedBytes >= restoreStaging.expectedBytes and restoreStaging.chunks.size() > 0;
    };
  };
};
