import type {
  AboutDocument,
  AboutNode,
  AboutSaveError,
  AboutSaveResult,
  Category,
  CategoryRecord,
  Comment,
  Contributor,
  ContributorError,
  ContributorResult,
  CreatePostInput,
  HeadingNode,
  ImageNode,
  InlineSpan,
  Post,
  ProfileUpdate,
  RibTickler,
  SaveProfileResult,
  Settings,
  SortMode,
  Tag,
  TagRecord,
  User,
  UserProfile,
  UserRole,
  UserStatus,
  VideoNode,
} from "@/lib/backend";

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
  SortMode,
  UserRole,
  UserStatus,
  ProfileUpdate,
  SaveProfileResult,
  AboutDocument,
  AboutNode,
  AboutSaveError,
  AboutSaveResult,
  HeadingNode,
  ImageNode,
  InlineSpan,
  VideoNode,
};
// A post's `status` is the single source of truth for Draft vs Published, so
// there is no separate draft input type: create and update both carry the
// chosen status on the post itself.
export { PostStatus, ProfileError } from "@/lib/backend";

/** Sort modes accepted by the feed. */
export type FeedSort = SortMode;

/** A user's pinned post id, or null when they have none pinned. */
export type PinnedPostId = bigint | null;

/**
 * Resolve a hook from the `@/lib/api` module namespace defensively, at call
 * time. Tests partially mock `@/lib/api` with only the hooks a page needs, and
 * Vitest's module mock throws on any access to an undefined export, so the
 * property read itself must be guarded. In the app every hook is present, so
 * this always returns the real implementation.
 *
 * The read is lazy (inside the caller's hook body) rather than a top-level
 * destructure so it runs after both modules have finished evaluating, avoiding
 * the circular import between `@/lib/api` and `@/hooks/useAuth`.
 */
export function resolveApiHook<T>(
  namespace: Record<string, unknown>,
  name: string,
): T | undefined {
  try {
    return namespace[name] as T | undefined;
  } catch {
    return undefined;
  }
}

/** Date ordering for a profile's posts and comments lists. */
export type ProfileSort = "newest" | "oldest";

/** Date ordering for the owner-only Drafts tab. */
export type DraftSort = "newest" | "oldest";

/** Active tab on a user profile. */
export type ProfileTab = "posts" | "comments" | "drafts";

/**
 * Normalize an unknown URL search value (e.g. the profile route's `?sort=`
 * param) into a valid `ProfileSort`, defaulting to newest.
 */
export function parseProfileSort(value: unknown): ProfileSort {
  return value === "oldest" ? "oldest" : "newest";
}

/**
 * Normalize an unknown URL search value (e.g. the profile route's `?draftSort=`
 * param) into a valid `DraftSort`, defaulting to newest.
 */
export function parseDraftSort(value: unknown): DraftSort {
  return value === "oldest" ? "oldest" : "newest";
}

/**
 * Normalize an unknown URL search value (e.g. the profile route's `?tab=`
 * param) into a valid `ProfileTab`, defaulting to posts.
 */
export function parseProfileTab(value: unknown): ProfileTab {
  if (value === "comments" || value === "drafts") return value;
  return "posts";
}
