import type { Principal } from "@icp-sdk/core/principal";
export interface Some<T> {
    __kind__: "Some";
    value: T;
}
export interface None {
    __kind__: "None";
}
export type Option<T> = Some<T> | None;
import type { ExternalBlob } from "@caffeineai/object-storage";
export type { ExternalBlob } from "@caffeineai/object-storage";
export type AboutDocument = Array<AboutNode>;
export type AboutNode = {
    __kind__: "bullets";
    bullets: Array<Array<InlineSpan>>;
} | {
    __kind__: "video";
    video: VideoNode;
} | {
    __kind__: "heading";
    heading: HeadingNode;
} | {
    __kind__: "image";
    image: ImageNode;
} | {
    __kind__: "paragraph";
    paragraph: Array<InlineSpan>;
};
export interface AboutRecord {
    alt?: string;
    title?: string;
    blob: string;
    kind: string;
    elements: string;
    nodes: string;
    caption?: string;
    position: bigint;
    videoId: string;
}
export type AboutSaveError = {
    __kind__: "emptyImageBlob";
    emptyImageBlob: {
        index: bigint;
    };
} | {
    __kind__: "tooManyNodes";
    tooManyNodes: {
        max: bigint;
        count: bigint;
    };
} | {
    __kind__: "spanTooLong";
    spanTooLong: {
        max: bigint;
        length: bigint;
        index: bigint;
    };
} | {
    __kind__: "invalidLink";
    invalidLink: {
        url: string;
        index: bigint;
    };
} | {
    __kind__: "invalidVideoId";
    invalidVideoId: {
        index: bigint;
        videoId: string;
    };
} | {
    __kind__: "invalidHeadingLevel";
    invalidHeadingLevel: {
        level: bigint;
        index: bigint;
    };
} | {
    __kind__: "captionTooLong";
    captionTooLong: {
        max: bigint;
        length: bigint;
        index: bigint;
    };
};
export type AboutSaveResult = {
    __kind__: "ok";
    ok: {
        count: bigint;
    };
} | {
    __kind__: "err";
    err: AboutSaveError;
};
export interface BackupDocument {
    categories: Array<CategoryRecord>;
    about: Array<AboutRecord>;
    pinnedPosts: Array<PinnedPostRecord>;
    messages: Array<MessageRecord>;
    exportedAt: Timestamp;
    ribticklers: Array<RibTicklerRecord>;
    version: bigint;
    settings?: SettingsRecord;
    commentVotes: Array<VoteRecord>;
    users: Array<UserRecord>;
    conversations: Array<ConversationRecord>;
    comments: Array<CommentRecord>;
    posts: Array<PostRecord>;
    contributors: Array<ContributorRecord>;
    postVotes: Array<VoteRecord>;
}
export interface Category {
    name: string;
    createdAt: bigint;
    parent?: string;
}
export interface CategoryRecord {
    name: string;
    createdAt: Timestamp;
    tags: Array<TagRecord>;
    parent?: string;
}
export interface Cell {
    value: Value;
    name: string;
}
export interface Comment {
    id: bigint;
    body: string;
    createdAt: bigint;
    author: Principal;
    score: bigint;
    image?: ExternalBlob;
    parentId?: bigint;
    postId: bigint;
}
export interface CommentRecord {
    id: bigint;
    body: string;
    createdAt: Timestamp;
    author: Principal;
    score: bigint;
    image?: ExternalBlob;
    parentId?: bigint;
    postId: bigint;
}
export interface Contributor {
    principal: Principal;
    addedAt: bigint;
}
export type ContributorError = {
    __kind__: "capReached";
    capReached: {
        max: bigint;
        reason: string;
    };
} | {
    __kind__: "invalidPrincipal";
    invalidPrincipal: string;
} | {
    __kind__: "notCanonicalAdmin";
    notCanonicalAdmin: null;
} | {
    __kind__: "notContributor";
    notContributor: Principal;
} | {
    __kind__: "alreadyContributor";
    alreadyContributor: Principal;
};
export interface ContributorRecord {
    principal: Principal;
    addedAt: Timestamp;
}
export type ContributorResult = {
    __kind__: "ok";
    ok: Array<Contributor>;
} | {
    __kind__: "err";
    err: ContributorError;
};
export type ConversationId = bigint;
export interface ConversationRecord {
    id: bigint;
    participants: Array<Principal>;
    lastMessageAt: Timestamp;
    createdAt: Timestamp;
}
export interface ConversationSummary {
    id: bigint;
    lastMessageBody?: string;
    otherParticipant: UserId;
    lastMessageAt: Timestamp;
    otherUsername: string;
    unreadCount: bigint;
}
export interface ConversationUnread {
    conversationId: ConversationId;
    unreadCount: bigint;
}
export interface CreatePostInput {
    status: PostStatus;
    title: string;
    body: string;
    link?: string;
    tagIds: Array<bigint>;
    category: string;
    images: Array<PostImage>;
}
export interface DraftInput {
    title: string;
    body: string;
    link?: string;
    tagIds: Array<bigint>;
    category: string;
    images: Array<PostImage>;
}
export type Error_ = {
    __kind__: "FrontendOriginsNotConfigured";
    FrontendOriginsNotConfigured: null;
} | {
    __kind__: "MixedSsoSources";
    MixedSsoSources: {
        otherKeys: Array<string>;
        ssoKeys: Array<string>;
    };
} | {
    __kind__: "Stale";
    Stale: {
        ageNs: bigint;
    };
} | {
    __kind__: "MalformedCandid";
    MalformedCandid: null;
} | {
    __kind__: "AmbiguousAttribute";
    AmbiguousAttribute: {
        field: string;
        sources: Array<string>;
    };
} | {
    __kind__: "NoAttributes";
    NoAttributes: null;
} | {
    __kind__: "UnknownNonce";
    UnknownNonce: null;
} | {
    __kind__: "UntrustedSsoSource";
    UntrustedSsoSource: {
        domain: string;
    };
} | {
    __kind__: "MissingField";
    MissingField: string;
} | {
    __kind__: "FrontendOriginMismatch";
    FrontendOriginMismatch: {
        got: string;
        expected: Array<string>;
    };
};
export interface HeadingNode {
    level: bigint;
    spans: Array<InlineSpan>;
}
export interface ImageNode {
    alt?: string;
    blob: ExternalBlob;
    caption?: string;
}
export interface InlineSpan {
    italic: boolean;
    bold: boolean;
    link?: string;
    text: string;
}
export type MarkReadResult = {
    __kind__: "ok";
    ok: UnreadSummary;
} | {
    __kind__: "err";
    err: MessageError;
};
export interface Message {
    id: bigint;
    body: string;
    createdAt: Timestamp;
    recipient: UserId;
    sender: UserId;
    conversationId: bigint;
}
export interface MessageRecord {
    id: bigint;
    body: string;
    createdAt: Timestamp;
    recipient: Principal;
    sender: Principal;
    conversationId: bigint;
}
export interface PinnedPostRecord {
    author: Principal;
    postId: bigint;
}
export interface Post {
    id: bigint;
    status: PostStatus;
    title: string;
    body: string;
    link?: string;
    createdAt: bigint;
    author: Principal;
    score: bigint;
    tagIds: Array<bigint>;
    updatedAt: bigint;
    commentCount: bigint;
    category: string;
    images: Array<PostImage>;
}
export interface PostImage {
    blob: ExternalBlob;
    caption?: string;
    position: bigint;
}
export interface PostRecord {
    id: bigint;
    status: PostStatus;
    title: string;
    body: string;
    link?: string;
    createdAt: Timestamp;
    author: Principal;
    score: bigint;
    tagIds: Array<bigint>;
    updatedAt: Timestamp;
    commentCount: bigint;
    category: string;
    images: Array<ExternalBlob>;
}
export interface ProfileUpdate {
    username: string;
    description?: string;
    avatar?: ExternalBlob;
}
export type RestoreError = {
    __kind__: "emptyBackup";
    emptyBackup: null;
} | {
    __kind__: "commitFailed";
    commitFailed: string;
} | {
    __kind__: "noUploadInProgress";
    noUploadInProgress: null;
} | {
    __kind__: "chunkTooLarge";
    chunkTooLarge: {
        max: bigint;
        size: bigint;
    };
} | {
    __kind__: "notAdmin";
    notAdmin: null;
} | {
    __kind__: "invalidJson";
    invalidJson: string;
} | {
    __kind__: "chunkOutOfOrder";
    chunkOutOfOrder: {
        expected: bigint;
        received: bigint;
    };
} | {
    __kind__: "uploadIncomplete";
    uploadIncomplete: {
        expected: bigint;
        received: bigint;
    };
} | {
    __kind__: "unsupportedVersion";
    unsupportedVersion: {
        found: bigint;
        supported: bigint;
        minSupported: bigint;
    };
};
export type RestoreResult = {
    __kind__: "ok";
    ok: RestoreSummary;
} | {
    __kind__: "err";
    err: RestoreError;
};
export interface RestoreSummary {
    categories: bigint;
    about: bigint;
    messages: bigint;
    ribticklers: bigint;
    settings: boolean;
    commentVotes: bigint;
    users: bigint;
    conversations: bigint;
    comments: bigint;
    posts: bigint;
    contributors: bigint;
    postVotes: bigint;
}
export type Result = {
    __kind__: "ok";
    ok: null;
} | {
    __kind__: "err";
    err: ProfileError;
};
export type Result_1 = {
    __kind__: "ok";
    ok: Tag;
} | {
    __kind__: "err";
    err: string;
};
export type Result_2 = {
    __kind__: "ok";
    ok: Array<Message>;
} | {
    __kind__: "err";
    err: MessageError;
};
export type Result_3 = {
    __kind__: "ok";
    ok: null;
} | {
    __kind__: "err";
    err: string;
};
export type Result_4 = {
    __kind__: "ok";
    ok: null;
} | {
    __kind__: "err";
    err: Error_;
};
export interface Result__1 {
    hasMore: boolean;
    rows: Array<Array<Cell>>;
}
export interface RibTickler {
    id: bigint;
    createdAt: bigint;
    image: ExternalBlob;
}
export interface RibTicklerRecord {
    id: bigint;
    createdAt: Timestamp;
    image: ExternalBlob;
}
export type SendMessageResult = {
    __kind__: "ok";
    ok: Message;
} | {
    __kind__: "err";
    err: MessageError;
};
export interface Settings {
    defaultSort: SortMode;
    siteName: string;
    maxPostLength: bigint;
}
export interface SettingsRecord {
    defaultSort: SortMode;
    siteName: string;
    maxPostLength: bigint;
}
export type StartConversationResult = {
    __kind__: "ok";
    ok: ConversationId;
} | {
    __kind__: "err";
    err: MessageError;
};
export interface Tag {
    id: bigint;
    name: string;
    createdAt: bigint;
}
export interface TagRecord {
    id: bigint;
    name: string;
    createdAt: Timestamp;
}
export type Timestamp = bigint;
export interface UnreadSummary {
    total: bigint;
    perConversation: Array<ConversationUnread>;
}
export interface UpdatePostInput {
    status: PostStatus;
    title: string;
    body: string;
    link?: string;
    tagIds: Array<bigint>;
    category: string;
    images: Array<PostImage>;
}
export interface UploadStatus {
    receivedBytes: bigint;
    receivedChunks: bigint;
    complete: boolean;
}
export interface User {
    id: Principal;
    status: UserStatus;
    username: string;
    joinDate: bigint;
    description: string;
    klout: bigint;
    avatar?: ExternalBlob;
}
export type UserId = Principal;
export interface UserProfile {
    username: string;
    description?: string;
    avatar?: ExternalBlob;
}
export interface UserRecord {
    id: Principal;
    status: UserStatus;
    username: string;
    joinDate: Timestamp;
    description: string;
    klout: bigint;
    avatar?: ExternalBlob;
}
export type Value = {
    __kind__: "int";
    int: bigint;
} | {
    __kind__: "nat";
    nat: bigint;
} | {
    __kind__: "float";
    float: number;
} | {
    __kind__: "bool";
    bool: boolean;
} | {
    __kind__: "null";
    null: null;
} | {
    __kind__: "text";
    text: string;
};
export interface VideoNode {
    title?: string;
    videoId: string;
}
export interface VoteRecord {
    voter: Principal;
    vote: bigint;
    targetId: bigint;
}
export enum MessageError {
    notParticipant = "notParticipant",
    bodyTooLong = "bodyTooLong",
    unknownRecipient = "unknownRecipient",
    anonymous = "anonymous",
    unknownConversation = "unknownConversation",
    selfMessage = "selfMessage",
    emptyBody = "emptyBody"
}
export enum PostStatus {
    published = "published",
    draft = "draft"
}
export enum ProfileError {
    descriptionTooLong = "descriptionTooLong",
    anonymous = "anonymous",
    emptyUsername = "emptyUsername",
    usernameTaken = "usernameTaken"
}
export enum SortMode {
    hot = "hot",
    new = "new",
    top = "top"
}
export enum UserRole {
    admin = "admin",
    user = "user",
    guest = "guest"
}
export enum UserStatus {
    active = "active",
    banned = "banned",
    suspended = "suspended"
}
export interface backendInterface {
    addComment(postId: bigint, parentId: bigint | null, body: string, image: ExternalBlob | null): Promise<bigint>;
    addContributor(principalText: string): Promise<ContributorResult>;
    addRibTickler(image: ExternalBlob): Promise<bigint>;
    assignCallerUserRole(user: Principal, role: UserRole): Promise<void>;
    banUser(principal: Principal): Promise<void>;
    beginRestore(totalBytes: bigint): Promise<void>;
    claimAdmin(): Promise<void>;
    commitRestore(): Promise<RestoreResult>;
    createCategory(name: string, parent: string | null): Promise<void>;
    createPost(input: CreatePostInput): Promise<bigint>;
    createTag(category: string, name: string): Promise<Result_1>;
    deleteCategory(name: string, parent: string | null): Promise<void>;
    deleteComment(id: bigint): Promise<void>;
    deleteOwnComment(commentId: bigint): Promise<void>;
    deleteOwnDraft(id: bigint): Promise<void>;
    deleteOwnPost(id: bigint): Promise<void>;
    deletePost(id: bigint): Promise<void>;
    deleteRibTickler(id: bigint): Promise<void>;
    deleteTag(category: string, tagId: bigint): Promise<Result_3>;
    execute(qJson: string): Promise<Result__1>;
    exportBackup(): Promise<BackupDocument>;
    getAboutDocument(): Promise<AboutDocument>;
    getApiDoc(): Promise<string>;
    getCallerUserProfile(): Promise<User | null>;
    getCallerUserRole(): Promise<UserRole>;
    getCategory(name: string, parent: string | null): Promise<Category | null>;
    getComments(postId: bigint): Promise<Array<Comment>>;
    getCommentsByAuthor(author: Principal): Promise<Array<Comment>>;
    getConversationMessages(conversationId: bigint): Promise<Result_2>;
    getFeed(sort: SortMode): Promise<Array<Post>>;
    getMyDrafts(): Promise<Array<Post>>;
    getMyPinnedPost(): Promise<bigint | null>;
    getMyUnreadSummary(): Promise<UnreadSummary>;
    getOrCreateConversationWith(other: Principal): Promise<StartConversationResult>;
    getPinnedPost(author: Principal): Promise<bigint | null>;
    getPost(id: bigint): Promise<Post | null>;
    getPostsByAuthor(author: Principal): Promise<Array<Post>>;
    getPostsByCategory(category: string): Promise<Array<Post>>;
    getRestoreStatus(): Promise<UploadStatus>;
    getRibTicklers(): Promise<Array<RibTickler>>;
    getSettings(): Promise<Settings>;
    getUserByUsername(username: string): Promise<User | null>;
    getUserProfile(user: Principal): Promise<User | null>;
    isAdminClaimUsed(): Promise<boolean>;
    isCallerAdmin(): Promise<boolean>;
    listAllComments(): Promise<Array<Comment>>;
    listAllPosts(): Promise<Array<Post>>;
    listAllTags(): Promise<Array<[string, Array<Tag>]>>;
    listCategories(): Promise<Array<Category>>;
    listContributors(): Promise<Array<Contributor>>;
    listMyConversations(): Promise<Array<ConversationSummary>>;
    listRibTicklers(): Promise<Array<RibTickler>>;
    listTags(category: string): Promise<Array<Tag>>;
    listUsers(): Promise<Array<User>>;
    markConversationRead(conversationId: bigint): Promise<MarkReadResult>;
    pinPost(id: bigint): Promise<void>;
    publishDraft(id: bigint): Promise<Post>;
    reactivateUser(principal: Principal): Promise<void>;
    registerCaller(): Promise<void>;
    removeContributor(principalText: string): Promise<ContributorResult>;
    renameCategory(oldName: string, newName: string, parent: string | null): Promise<void>;
    renameTag(category: string, tagId: bigint, name: string): Promise<Result_1>;
    resetAdminAssignment(): Promise<void>;
    saveAboutDocument(nodes: AboutDocument): Promise<AboutSaveResult>;
    /**
     * / Saves the caller's profile (username + avatar) with validation.
     * / Anonymous callers receive #anonymous; empty or duplicate usernames are rejected.
     * / Saving a profile also registers the caller in access control (granting the
     * / #user role, or #admin for the hardcoded admin principal) so a profile-only
     * / user can post, comment, and vote without a separate registration call.
     */
    saveCallerProfile(update: ProfileUpdate): Promise<Result>;
    saveCallerUserProfile(profile: UserProfile): Promise<void>;
    saveDraft(input: DraftInput): Promise<bigint>;
    schema(): Promise<string>;
    searchMembers(term: string): Promise<Array<User>>;
    searchPosts(searchTerm: string): Promise<Array<Post>>;
    sendMessage(conversationId: bigint, body: string): Promise<SendMessageResult>;
    startConversation(other: Principal): Promise<StartConversationResult>;
    suspendUser(principal: Principal): Promise<void>;
    unpinPost(): Promise<void>;
    updateComment(commentId: bigint, body: string): Promise<Comment>;
    updateDraft(id: bigint, input: DraftInput): Promise<Post>;
    updatePost(id: bigint, input: UpdatePostInput): Promise<Post>;
    updateSettings(newSettings: Settings): Promise<void>;
    uploadChunk(index: bigint, data: Uint8Array): Promise<UploadStatus>;
    voteComment(commentId: bigint, value: bigint): Promise<void>;
    votePost(postId: bigint, value: bigint): Promise<void>;
}
