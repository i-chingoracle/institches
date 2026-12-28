/**
 * Backend client wrapper around the generated bindings.
 *
 * Re-exports the generated `createActor` factory and the public type contract
 * so application code imports from a single stable location (`@/lib/backend`)
 * instead of reaching into the generated `@/backend` module directly.
 */
export { createActor, Backend } from "@/backend";
export type {
  Post,
  Comment,
  Contributor,
  ContributorError,
  ContributorResult,
  User,
  Category,
  CategoryRecord,
  Tag,
  TagRecord,
  Settings,
  RibTickler,
  UserProfile,
  CreatePostInput,
  DraftInput,
  UpdatePostInput,
  PostImage,
  ExternalBlob,
  ProfileUpdate,
  Result as SaveProfileResult,
  BackupDocument,
  RestoreError,
  RestoreResult,
  RestoreSummary,
  UploadStatus,
  AboutDocument,
  AboutNode,
  AboutRecord,
  AboutSaveError,
  AboutSaveResult,
  HeadingNode,
  ImageNode,
  InlineSpan,
  VideoNode,
  ConversationSummary,
  ConversationRecord,
  ConversationId,
  ConversationUnread,
  UnreadSummary,
  MarkReadResult,
  Message,
  MessageRecord,
  SendMessageResult,
  StartConversationResult,
  Result_2 as ConversationMessagesResult,
} from "@/backend";
export {
  PostStatus,
  SortMode,
  UserRole,
  UserStatus,
  ProfileError,
  MessageError,
} from "@/backend";
