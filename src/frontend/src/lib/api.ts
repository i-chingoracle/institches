import { useAuth } from "@/hooks/useAuth";
import {
  MessageError,
  PostStatus,
  ProfileError,
  SortMode,
  createActor,
} from "@/lib/backend";
import type {
  AboutDocument,
  AboutSaveResult,
  Category,
  Comment,
  Contributor,
  ContributorResult,
  ConversationMessagesResult,
  ConversationSummary,
  CreatePostInput,
  DraftInput,
  ExternalBlob,
  MarkReadResult,
  Post,
  PostImage,
  ProfileUpdate,
  RibTickler,
  SendMessageResult,
  Settings,
  StartConversationResult,
  Tag,
  UnreadSummary,
  UpdatePostInput,
  User,
  UserProfile,
} from "@/lib/backend";
import { MAX_POST_IMAGES } from "@/lib/upload";
import { useActor, useInternetIdentity } from "@caffeineai/core-infrastructure";
import type { Principal } from "@icp-sdk/core/principal";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";

/* ------------------------------------------------------------------ */
/* Queries                                                             */
/* ------------------------------------------------------------------ */

/**
 * Map a SortMode enum value to its candid-shaped variant object. The generated
 * serializer returns any non-enum value unchanged, so passing the variant
 * object directly keeps `getFeed` and `updateSettings` encoding correctly for
 * every sort mode, including `new`.
 */
function sortModeToCandid(sort: SortMode): unknown {
  switch (sort) {
    case SortMode.hot:
      return { hot: null };
    case SortMode.new:
      return { new: null };
    case SortMode.top:
      return { top: null };
  }
}

export function useFeed(sort: SortMode) {
  const { actor, isFetching } = useActor(createActor);
  return useQuery({
    queryKey: ["feed", sort],
    queryFn: async () => {
      if (!actor) return [] as Post[];
      return actor.getFeed(sortModeToCandid(sort) as SortMode);
    },
    enabled: !!actor && !isFetching,
  });
}

export function useSearchPosts(searchTerm: string) {
  const { actor, isFetching } = useActor(createActor);
  return useQuery({
    queryKey: ["searchPosts", searchTerm],
    queryFn: async () => {
      if (!actor) return [] as Post[];
      return actor.searchPosts(searchTerm);
    },
    enabled: !!actor && !isFetching && searchTerm.trim().length > 0,
  });
}

export function useGetPost(id: bigint) {
  const { actor, isFetching } = useActor(createActor);
  return useQuery({
    queryKey: ["post", id],
    queryFn: async () => {
      if (!actor) return null;
      return actor.getPost(id);
    },
    enabled: !!actor && !isFetching,
  });
}

export function useGetComments(postId: bigint) {
  const { actor, isFetching } = useActor(createActor);
  return useQuery({
    queryKey: ["comments", postId],
    queryFn: async () => {
      if (!actor) return [] as Comment[];
      return actor.getComments(postId);
    },
    enabled: !!actor && !isFetching,
  });
}

export function useListCategories() {
  const { actor, isFetching } = useActor(createActor);
  return useQuery({
    queryKey: ["categories"],
    queryFn: async () => {
      if (!actor) return [] as Category[];
      return actor.listCategories();
    },
    enabled: !!actor && !isFetching,
  });
}

/**
 * Resolve a single category by name, scoped by its parent context. Sub-category
 * names are only unique among siblings, so the same name may exist under
 * different parents; passing `parent` (or `null` for a top-level category)
 * keeps identically named sub-categories distinguishable. The parent is part of
 * the query key so two same-named sub-categories under different parents never
 * share a cache entry.
 */
export function useGetCategory(name: string, parent?: string | null) {
  const { actor, isFetching } = useActor(createActor);
  const parentKey = parent ?? null;
  return useQuery({
    queryKey: ["category", name, parentKey],
    queryFn: async () => {
      if (!actor) return null;
      return actor.getCategory(name, parentKey);
    },
    enabled: !!actor && !isFetching && name.length > 0,
  });
}

export function useGetPostsByCategory(category: string) {
  const { actor, isFetching } = useActor(createActor);
  return useQuery({
    queryKey: ["postsByCategory", category],
    queryFn: async () => {
      if (!actor) return [] as Post[];
      return actor.getPostsByCategory(category);
    },
    enabled: !!actor && !isFetching && category.length > 0,
  });
}

export function useGetSettings() {
  const { actor, isFetching } = useActor(createActor);
  return useQuery({
    queryKey: ["settings"],
    queryFn: async () => {
      if (!actor) throw new Error("Actor not available");
      return actor.getSettings();
    },
    enabled: !!actor && !isFetching,
  });
}

export function useGetUserProfile(user: Principal) {
  const { actor, isFetching } = useActor(createActor);
  return useQuery({
    queryKey: ["userProfile", user.toString()],
    queryFn: async () => {
      if (!actor) return null;
      return actor.getUserProfile(user);
    },
    enabled: !!actor && !isFetching,
  });
}

export function useGetUserByUsername(username: string) {
  const { actor, isFetching } = useActor(createActor);
  return useQuery({
    queryKey: ["userByUsername", username],
    queryFn: async () => {
      if (!actor) return null;
      return actor.getUserByUsername(username);
    },
    enabled: !!actor && !isFetching && username.length > 0,
  });
}

export function useGetPostsByAuthor(author: User["id"]) {
  const { actor, isFetching } = useActor(createActor);
  return useQuery({
    queryKey: ["postsByAuthor", author.toString()],
    queryFn: async () => {
      if (!actor) return [] as Post[];
      const posts = await actor.getPostsByAuthor(author);
      // Drafts are private to their author. The backend already excludes them
      // from other users' profiles, but filter defensively so a draft can
      // never leak into a public posts list.
      return posts.filter((post) => post.status !== PostStatus.draft);
    },
    enabled: !!actor && !isFetching,
  });
}

/**
 * The signed-in caller's own pinned post id, or null when nothing is pinned.
 * Caller-scoped on the backend, so it is only meaningful for an authenticated
 * author. The cache key includes the caller principal (as `useGetMyDrafts`
 * does) so a shared browser cannot serve one author's pinned id to the next
 * signed-in user while the new caller's fetch is in flight.
 */
export function useGetMyPinnedPost(enabled = true) {
  const { identity } = useAuth();
  const { actor, isFetching } = useActor(createActor);
  const principal = identity?.getPrincipal().toString() ?? "anonymous";
  return useQuery({
    queryKey: ["myPinnedPost", principal],
    queryFn: async () => {
      if (!actor) return null;
      return actor.getMyPinnedPost();
    },
    enabled: enabled && !!actor && !isFetching,
  });
}

/**
 * The pinned post id for a profile author, or null when they have none pinned.
 * Public read, so it is safe for any viewer; the author principal is part of
 * the query key so each profile caches its own pinned id.
 */
export function useGetPinnedPost(author: User["id"]) {
  const { actor, isFetching } = useActor(createActor);
  return useQuery({
    queryKey: ["pinnedPost", author.toString()],
    queryFn: async () => {
      if (!actor) return null;
      return actor.getPinnedPost(author);
    },
    enabled: !!actor && !isFetching,
  });
}

/**
 * Pin one of the caller's own posts to the top of their profile. The backend
 * enforces that only the post's author may pin and that at most one post per
 * user is pinned, so pinning a second post replaces the first. On success the
 * profile post list, the pinned-post reads, and the post detail are
 * invalidated so the pinned post moves to the top without a manual reload.
 */
export function usePinPost() {
  const { actor } = useActor(createActor);
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (id: bigint) => {
      if (!actor) throw new Error("Actor not available");
      return actor.pinPost(id);
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["postsByAuthor"] });
      queryClient.invalidateQueries({ queryKey: ["pinnedPost"] });
      queryClient.invalidateQueries({ queryKey: ["myPinnedPost"] });
      queryClient.invalidateQueries({ queryKey: ["post"] });
    },
  });
}

/**
 * Remove the caller's pinned post. The backend unpins the caller's single
 * pinned post, so no id is needed. On success the profile post list, the
 * pinned-post reads, and the post detail are invalidated so the profile
 * returns to its normal ordering without a manual reload.
 */
export function useUnpinPost() {
  const { actor } = useActor(createActor);
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async () => {
      if (!actor) throw new Error("Actor not available");
      return actor.unpinPost();
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["postsByAuthor"] });
      queryClient.invalidateQueries({ queryKey: ["pinnedPost"] });
      queryClient.invalidateQueries({ queryKey: ["myPinnedPost"] });
      queryClient.invalidateQueries({ queryKey: ["post"] });
    },
  });
}

export function useGetCommentsByAuthor(author: User["id"]) {
  const { actor, isFetching } = useActor(createActor);
  return useQuery({
    queryKey: ["commentsByAuthor", author.toString()],
    queryFn: async () => {
      if (!actor) return [] as Comment[];
      return actor.getCommentsByAuthor(author);
    },
    enabled: !!actor && !isFetching,
  });
}

export function useGetRibTicklers() {
  const { actor, isFetching } = useActor(createActor);
  return useQuery({
    queryKey: ["ribTicklers"],
    queryFn: async () => {
      if (!actor) return [] as RibTickler[];
      return actor.getRibTicklers();
    },
    enabled: !!actor && !isFetching,
  });
}

export function useListRibTicklers() {
  const { actor, isFetching } = useActor(createActor);
  return useQuery({
    queryKey: ["ribTicklers"],
    queryFn: async () => {
      if (!actor) return [] as RibTickler[];
      return actor.listRibTicklers();
    },
    enabled: !!actor && !isFetching,
  });
}

export function useGetCallerUserProfile() {
  // Read the identity directly from the identity provider rather than through
  // `useAuth`. `useAuth` resolves and calls this hook, so calling `useAuth`
  // here would recurse without a base case (useAuth -> useGetCallerUserProfile
  // -> useAuth -> …) and overflow the stack on every page that renders the
  // navbar. `useInternetIdentity` is the same source `useAuth` reads from.
  const { identity } = useInternetIdentity();
  const { actor, isFetching: actorFetching } = useActor(createActor);
  // Scope the cache to the signed-in principal. `useActor` rebinding disables
  // the query but does not evict cached data, so an unscoped key would serve a
  // stale `null` (or another caller's profile) after a data reset or a shared
  // browser sign-in, masking a freshly created profile.
  const principal = identity?.getPrincipal().toString() ?? "anonymous";
  const query = useQuery({
    queryKey: ["currentUserProfile", principal],
    queryFn: async () => {
      if (!actor) throw new Error("Actor not available");
      return actor.getCallerUserProfile();
    },
    enabled: !!actor && !actorFetching,
    retry: false,
  });

  return {
    ...query,
    isLoading: actorFetching || query.isLoading,
    isFetched: !!actor && query.isFetched,
    // Report the actor-rebinding window as "fetching". When the signed-in
    // identity changes, useActor recreates the actor under a new query key, so
    // `actor` is null and this query is disabled (enabled: !!actor && !actorFetching)
    // while `actorFetching` is true. React Query's own `isFetching` is false for
    // a disabled query, which would leave `data` at a stale null from the earlier
    // anonymous lookup while `isFetching` is false — letting useAuth's
    // auto-registration effect overwrite a saved custom profile name with the
    // system default. Treating the rebinding window as fetching keeps the effect
    // from firing until the query has actually resolved for the signed-in caller.
    isFetching: actorFetching || query.isFetching,
  };
}

export function useGetCallerUserRole() {
  const { actor, isFetching } = useActor(createActor);
  return useQuery({
    queryKey: ["currentUserRole"],
    queryFn: async () => {
      if (!actor) throw new Error("Actor not available");
      return actor.getCallerUserRole();
    },
    enabled: !!actor && !isFetching,
  });
}

/**
 * Whether the one-time admin claim has already been consumed. The backend
 * exposes this as a public query, so it is safe to call for any caller
 * (including anonymous ones) and is the only reliable way to know whether the
 * claim action should still be offered. `useClaimAdmin` invalidates this query
 * on success so the claim action disappears without a manual reload.
 */
export function useIsAdminClaimUsed() {
  const { actor, isFetching } = useActor(createActor);
  return useQuery({
    queryKey: ["isAdminClaimUsed"],
    queryFn: async () => {
      if (!actor) return false;
      return actor.isAdminClaimUsed();
    },
    enabled: !!actor && !isFetching,
  });
}

/* ------------------------------------------------------------------ */
/* Mutations                                                           */
/* ------------------------------------------------------------------ */

/**
 * Normalize a post/draft image list before it is sent to the backend: keep at
 * most `MAX_POST_IMAGES`, assign `position` from the current array order so the
 * saved order matches what the author sees, and drop an empty caption rather
 * than sending an empty string. The backend contract is `PostImage[]`, so this
 * guarantees every save carries each image's caption and its saved position.
 */
function normalizePostImages(images: PostImage[]): PostImage[] {
  return images.slice(0, MAX_POST_IMAGES).map((image, index) => {
    const caption = image.caption?.trim();
    return {
      blob: image.blob,
      caption: caption ? caption : undefined,
      position: BigInt(index),
    };
  });
}

/**
 * Create a post through the unified post path. The input carries the author's
 * Publish or Draft choice on `status`, so a draft is created by the same call
 * that creates a published post. On success every surface the new post can
 * appear on is invalidated: the public feed and category lists, the author's
 * own posts list, and the caller's private draft list.
 */
export function useCreatePost() {
  const { actor } = useActor(createActor);
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (input: CreatePostInput) => {
      if (!actor) throw new Error("Actor not available");
      return actor.createPost(input);
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["feed"] });
      queryClient.invalidateQueries({ queryKey: ["postsByCategory"] });
      queryClient.invalidateQueries({ queryKey: ["postsByAuthor"] });
      queryClient.invalidateQueries({ queryKey: ["myDrafts"] });
    },
  });
}

export function useVotePost() {
  const { actor } = useActor(createActor);
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async ({
      postId,
      value,
    }: { postId: bigint; value: bigint }) => {
      if (!actor) throw new Error("Actor not available");
      return actor.votePost(postId, value);
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["feed"] });
      queryClient.invalidateQueries({ queryKey: ["post"] });
    },
  });
}

export function useVoteComment() {
  const { actor } = useActor(createActor);
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async ({
      commentId,
      value,
    }: {
      commentId: bigint;
      value: bigint;
    }) => {
      if (!actor) throw new Error("Actor not available");
      return actor.voteComment(commentId, value);
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["comments"] });
    },
  });
}

export function useAddComment() {
  const { actor } = useActor(createActor);
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async ({
      postId,
      parentId,
      body,
      image,
    }: {
      postId: bigint;
      parentId: bigint | null;
      body: string;
      image?: ExternalBlob | null;
    }) => {
      if (!actor) throw new Error("Actor not available");
      return actor.addComment(postId, parentId, body, image ?? null);
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["comments"] });
      queryClient.invalidateQueries({ queryKey: ["post"] });
    },
  });
}

export function useSaveCallerUserProfile() {
  const { actor } = useActor(createActor);
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (profile: UserProfile) => {
      if (!actor) throw new Error("Actor not available");
      return actor.saveCallerUserProfile(profile);
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["currentUserProfile"] });
    },
  });
}

/**
 * Register the signed-in caller with the backend. The backend grants #admin to
 * the hardcoded admin principal and #user to a caller with no existing role,
 * and ignores anonymous callers, so this is safe to call on every sign-in and
 * safe to repeat. It never touches the caller's saved profile.
 *
 * On success the admin-status query is invalidated so the Admin link appears
 * without a manual reload, and the caller profile is invalidated so the
 * profile stays in sync with the newly registered role.
 */
export function useRegisterCaller() {
  const { actor } = useActor(createActor);
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async () => {
      if (!actor) throw new Error("Actor not available");
      return actor.registerCaller();
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["isCallerAdmin"] });
      queryClient.invalidateQueries({ queryKey: ["currentUserProfile"] });
    },
  });
}

/**
 * One-time admin recovery. The backend gates `resetAdminAssignment()` to the
 * hardcoded admin principal and permanently disables it after the first
 * successful call, so this is safe to expose on the Access Denied screen: any
 * other caller is rejected by the backend and cannot use it to seize admin.
 *
 * On success the admin-status query is invalidated so `useIsAdmin` re-fetches
 * and the Admin area becomes available without a manual reload.
 */
export function useResetAdminAssignment() {
  const { actor } = useActor(createActor);
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async () => {
      if (!actor) throw new Error("Backend is not ready");
      return actor.resetAdminAssignment();
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["isCallerAdmin"] });
      queryClient.invalidateQueries({ queryKey: ["currentUserRole"] });
    },
  });
}

/**
 * One-time owner claim. The backend gates `claimAdmin()` only on a
 * non-anonymous caller plus the one-time `adminClaimUsed` flag: the first
 * authenticated caller to invoke it is bound to `#admin`, and every later
 * invocation is a no-op. It is not restricted to the hardcoded admin
 * principal, so the claim is the escape hatch when the owner's derived
 * principal differs from the hardcoded one.
 *
 * Because the backend returns `false` without trapping once the claim has been
 * used, a second invocation still resolves successfully even though no role
 * changed. Callers must not treat a resolved mutation as proof that admin was
 * granted; re-check `useIsAdmin` after the invalidation below.
 *
 * On success the admin-status query is invalidated so `useIsAdmin` re-fetches
 * and the Admin area becomes available without a manual reload.
 */
export function useClaimAdmin() {
  const { actor } = useActor(createActor);
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async () => {
      if (!actor) throw new Error("Backend is not ready");
      return actor.claimAdmin();
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["isCallerAdmin"] });
      queryClient.invalidateQueries({ queryKey: ["currentUserRole"] });
      queryClient.invalidateQueries({ queryKey: ["isAdminClaimUsed"] });
    },
  });
}

/** User-facing messages for the backend's profile-save error variants. */
const PROFILE_ERROR_MESSAGES: Record<ProfileError, string> = {
  [ProfileError.anonymous]: "You must be signed in to update your profile.",
  [ProfileError.emptyUsername]: "Username can't be empty.",
  [ProfileError.usernameTaken]: "That username is already taken.",
  [ProfileError.descriptionTooLong]:
    "Profile description must be 500 characters or fewer.",
};

/**
 * Save the signed-in caller's profile (username and/or avatar). The backend
 * returns a `Result` whose error variants map to user-facing messages; a
 * failed save throws so the caller can surface `mutation.error.message`.
 * On success the caller profile and username lookups are invalidated so the
 * navbar and profile page reflect the saved name and avatar.
 */
export function useSaveCallerProfile() {
  const { actor } = useActor(createActor);
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (update: ProfileUpdate) => {
      if (!actor) throw new Error("Backend is not ready");
      const result = await actor.saveCallerProfile(update);
      if (result.__kind__ === "err") {
        throw new Error(PROFILE_ERROR_MESSAGES[result.err]);
      }
      return result.ok;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["currentUserProfile"] });
      queryClient.invalidateQueries({ queryKey: ["userByUsername"] });
    },
  });
}

/**
 * Create a category, optionally nested under a parent category. The backend
 * accepts a `null` parent for a top-level category, so a bare string name is
 * still valid and keeps existing call sites working.
 */
export function useCreateCategory() {
  const { actor } = useActor(createActor);
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (
      input: string | { name: string; parent?: string | null },
    ) => {
      if (!actor) throw new Error("Actor not available");
      const name = typeof input === "string" ? input : input.name;
      const parent = typeof input === "string" ? null : (input.parent ?? null);
      return actor.createCategory(name, parent);
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["categories"] });
    },
  });
}

/**
 * Rename a category and/or move it under a different parent. `parent` is
 * optional: omitting it leaves the category top-level, matching the previous
 * two-field call shape.
 */
export function useRenameCategory() {
  const { actor } = useActor(createActor);
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async ({
      oldName,
      newName,
      parent,
    }: {
      oldName: string;
      newName: string;
      parent?: string | null;
    }) => {
      if (!actor) throw new Error("Actor not available");
      return actor.renameCategory(oldName, newName, parent ?? null);
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["categories"] });
    },
  });
}

/**
 * Delete a category, scoped by its parent context. Sub-category names are only
 * unique among siblings, so the same name may exist under different parents;
 * passing `parent` (or `null` for a top-level category) removes exactly the
 * chosen occurrence. A bare string name is still accepted for a top-level
 * category, keeping existing call sites working.
 */
export function useDeleteCategory() {
  const { actor } = useActor(createActor);
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (
      input: string | { name: string; parent?: string | null },
    ) => {
      if (!actor) throw new Error("Actor not available");
      const name = typeof input === "string" ? input : input.name;
      const parent = typeof input === "string" ? null : (input.parent ?? null);
      return actor.deleteCategory(name, parent);
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["categories"] });
    },
  });
}

/* ------------------------------------------------------------------ */
/* Category tags                                                       */
/* ------------------------------------------------------------------ */

/**
 * The tags defined under one top-level category, alphabetized
 * case-insensitively. Tags are admin-managed and optional on a post, so this is
 * a public read used by the post picker, the category filter chips, and the
 * admin Categories area. The category name is part of the key so each
 * category's tags cache independently.
 */
export function useListTags(category: string) {
  const { actor, isFetching } = useActor(createActor);
  return useQuery({
    queryKey: ["tags", category],
    queryFn: async () => {
      if (!actor) return [] as Tag[];
      const tags = await actor.listTags(category);
      return [...tags].sort((a, b) =>
        a.name.localeCompare(b.name, undefined, { sensitivity: "base" }),
      );
    },
    enabled: !!actor && !isFetching && category.length > 0,
  });
}

/**
 * Every category's tags as `[categoryName, Tag[]]` pairs, for the admin
 * Categories area and any surface that needs all tags at once. Each tag list is
 * alphabetized case-insensitively to match `useListTags`.
 */
export function useListAllTags() {
  const { actor, isFetching } = useActor(createActor);
  return useQuery({
    queryKey: ["allTags"],
    queryFn: async () => {
      if (!actor) return [] as Array<[string, Tag[]]>;
      const pairs = await actor.listAllTags();
      return pairs.map(([category, tags]) => [
        category,
        [...tags].sort((a, b) =>
          a.name.localeCompare(b.name, undefined, { sensitivity: "base" }),
        ),
      ]) as Array<[string, Tag[]]>;
    },
    enabled: !!actor && !isFetching,
  });
}

/**
 * Invalidate every tag-derived cache plus the category list, so the admin area,
 * the post pickers, and the category filter chips all refresh after a tag
 * change. Category records carry their tags, so the category queries are
 * invalidated too.
 */
function invalidateTagCaches(queryClient: ReturnType<typeof useQueryClient>) {
  queryClient.invalidateQueries({ queryKey: ["tags"] });
  queryClient.invalidateQueries({ queryKey: ["allTags"] });
  queryClient.invalidateQueries({ queryKey: ["categories"] });
  queryClient.invalidateQueries({ queryKey: ["category"] });
}

/**
 * Create a tag under a category. The backend enforces the 6-tag cap and returns
 * a `Result`; a refusal (e.g. "A category can have at most 6 tags") is thrown
 * as the mutation error so the admin UI can show the backend's reason verbatim.
 */
export function useCreateTag() {
  const { actor } = useActor(createActor);
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async ({
      category,
      name,
    }: {
      category: string;
      name: string;
    }): Promise<Tag> => {
      if (!actor) throw new Error("Actor not available");
      const result = await actor.createTag(category, name);
      if (result.__kind__ === "err") throw new Error(result.err);
      return result.ok;
    },
    onSuccess: () => {
      invalidateTagCaches(queryClient);
    },
  });
}

/**
 * Rename a tag under a category. A backend refusal is thrown as the mutation
 * error so the admin UI can show the reason verbatim.
 */
export function useRenameTag() {
  const { actor } = useActor(createActor);
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async ({
      category,
      tagId,
      name,
    }: {
      category: string;
      tagId: bigint;
      name: string;
    }): Promise<Tag> => {
      if (!actor) throw new Error("Actor not available");
      const result = await actor.renameTag(category, tagId, name);
      if (result.__kind__ === "err") throw new Error(result.err);
      return result.ok;
    },
    onSuccess: () => {
      invalidateTagCaches(queryClient);
    },
  });
}

/**
 * Delete a tag under a category. A backend refusal is thrown as the mutation
 * error so the admin UI can show the reason verbatim.
 */
export function useDeleteTag() {
  const { actor } = useActor(createActor);
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async ({
      category,
      tagId,
    }: {
      category: string;
      tagId: bigint;
    }): Promise<void> => {
      if (!actor) throw new Error("Actor not available");
      const result = await actor.deleteTag(category, tagId);
      if (result.__kind__ === "err") throw new Error(result.err);
    },
    onSuccess: () => {
      invalidateTagCaches(queryClient);
    },
  });
}

export function useSuspendUser() {
  const { actor } = useActor(createActor);
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (principal: User["id"]) => {
      if (!actor) throw new Error("Actor not available");
      return actor.suspendUser(principal);
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["users"] });
    },
  });
}

export function useBanUser() {
  const { actor } = useActor(createActor);
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (principal: User["id"]) => {
      if (!actor) throw new Error("Actor not available");
      return actor.banUser(principal);
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["users"] });
    },
    // A refused ban (e.g. a contributor targeting an admin) leaves access
    // unchanged, so refetch on error too: the row must never stay stale.
    onError: () => {
      queryClient.invalidateQueries({ queryKey: ["users"] });
    },
  });
}

export function useReactivateUser() {
  const { actor } = useActor(createActor);
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (principal: User["id"]) => {
      if (!actor) throw new Error("Actor not available");
      return actor.reactivateUser(principal);
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["users"] });
    },
  });
}

export function useDeletePost() {
  const { actor } = useActor(createActor);
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (id: bigint) => {
      if (!actor) throw new Error("Actor not available");
      return actor.deletePost(id);
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["feed"] });
      queryClient.invalidateQueries({ queryKey: ["post"] });
    },
  });
}

export function useDeleteComment() {
  const { actor } = useActor(createActor);
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (id: bigint) => {
      if (!actor) throw new Error("Actor not available");
      return actor.deleteComment(id);
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["comments"] });
    },
  });
}

/**
 * Update a post through the unified post path. `UpdatePostInput.status` carries
 * the author's Publish or Draft choice, so the same call edits a post's content
 * and moves it between Draft and Published. Every surface the post can appear
 * on is invalidated, including the caller's private draft list.
 */
export function useUpdatePost() {
  const { actor } = useActor(createActor);
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async ({
      id,
      input,
    }: {
      id: bigint;
      input: UpdatePostInput;
    }) => {
      if (!actor) throw new Error("Actor not available");
      return actor.updatePost(id, {
        ...input,
        images: normalizePostImages(input.images),
      });
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["feed"] });
      queryClient.invalidateQueries({ queryKey: ["post"] });
      queryClient.invalidateQueries({ queryKey: ["postsByCategory"] });
      queryClient.invalidateQueries({ queryKey: ["postsByAuthor"] });
      queryClient.invalidateQueries({ queryKey: ["myDrafts"] });
    },
  });
}

/**
 * Delete one of the caller's own posts. Drafts are posts, so this is also the
 * delete path for a draft; the caller's private draft list is invalidated
 * alongside the public surfaces.
 */
export function useDeleteOwnPost() {
  const { actor } = useActor(createActor);
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (id: bigint) => {
      if (!actor) throw new Error("Actor not available");
      return actor.deleteOwnPost(id);
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["feed"] });
      queryClient.invalidateQueries({ queryKey: ["post"] });
      queryClient.invalidateQueries({ queryKey: ["postsByAuthor"] });
      queryClient.invalidateQueries({ queryKey: ["myDrafts"] });
    },
  });
}

/* ------------------------------------------------------------------ */
/* Drafts                                                              */
/* ------------------------------------------------------------------ */

/**
 * The signed-in caller's own drafts, newest first. Drafts are posts whose
 * `status` is `draft`, so this is the caller-scoped read side of the unified
 * post path: the same `Post` records the feed and profile render, filtered to
 * the caller's own drafts. Caller-scoped on the backend, so it is only
 * meaningful for an authenticated author; the Drafts tab is owner-only and
 * never rendered for a visitor.
 *
 * The cache key includes the caller principal (as `useIsAdmin` does) so a
 * shared browser cannot serve one author's cached drafts to the next signed-in
 * user: `useActor` rebinding disables the query but does not evict cached data,
 * so an unscoped key would briefly render another author's private drafts while
 * the new caller's fetch is in flight.
 */
export function useGetMyDrafts(enabled = true) {
  const { identity } = useAuth();
  const { actor, isFetching } = useActor(createActor);
  const principal = identity?.getPrincipal().toString() ?? "anonymous";
  return useQuery({
    queryKey: ["myDrafts", principal],
    queryFn: async () => {
      if (!actor) return [] as Post[];
      return actor.getMyDrafts();
    },
    enabled: enabled && !!actor && !isFetching,
  });
}

/**
 * Save a new draft through the dedicated draft path. Drafts may be saved with
 * an empty title, body, or category, so the caller skips publish validation.
 * On success the caller's private draft list is invalidated so the new draft
 * appears without a manual reload.
 */
export function useSaveDraft() {
  const { actor } = useActor(createActor);
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (input: DraftInput) => {
      if (!actor) throw new Error("Actor not available");
      return actor.saveDraft({
        ...input,
        images: normalizePostImages(input.images),
      });
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["myDrafts"] });
    },
  });
}

/**
 * Update an existing draft's content. Drafts may be saved with an empty title,
 * body, or category, so the caller skips publish validation. On success the
 * caller's private draft list is invalidated.
 */
export function useUpdateDraft() {
  const { actor } = useActor(createActor);
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async ({
      id,
      input,
    }: {
      id: bigint;
      input: DraftInput;
    }) => {
      if (!actor) throw new Error("Actor not available");
      return actor.updateDraft(id, {
        ...input,
        images: normalizePostImages(input.images),
      });
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["myDrafts"] });
    },
  });
}

/**
 * Publish a draft, moving it from the private draft list to the public
 * surfaces. The backend validates the required publish fields, so a draft
 * missing a title or body is rejected and the caller surfaces the error. On
 * success every surface the newly published post can appear on is invalidated,
 * including the caller's private draft list.
 */
export function usePublishDraft() {
  const { actor } = useActor(createActor);
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (id: bigint) => {
      if (!actor) throw new Error("Actor not available");
      return actor.publishDraft(id);
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["feed"] });
      queryClient.invalidateQueries({ queryKey: ["post"] });
      queryClient.invalidateQueries({ queryKey: ["postsByCategory"] });
      queryClient.invalidateQueries({ queryKey: ["postsByAuthor"] });
      queryClient.invalidateQueries({ queryKey: ["myDrafts"] });
    },
  });
}

/**
 * Delete one of the caller's own drafts. Drafts are private to their author, so
 * only the caller's private draft list needs invalidating.
 */
export function useDeleteOwnDraft() {
  const { actor } = useActor(createActor);
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (id: bigint) => {
      if (!actor) throw new Error("Actor not available");
      return actor.deleteOwnDraft(id);
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["myDrafts"] });
    },
  });
}

export function useUpdateComment() {
  const { actor } = useActor(createActor);
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async ({
      commentId,
      body,
    }: {
      commentId: bigint;
      body: string;
    }) => {
      if (!actor) throw new Error("Actor not available");
      return actor.updateComment(commentId, body);
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["comments"] });
    },
  });
}

export function useDeleteOwnComment() {
  const { actor } = useActor(createActor);
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (commentId: bigint) => {
      if (!actor) throw new Error("Actor not available");
      return actor.deleteOwnComment(commentId);
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["comments"] });
    },
  });
}

export function useAddRibTickler() {
  const { actor } = useActor(createActor);
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (image: RibTickler["image"]) => {
      if (!actor) throw new Error("Actor not available");
      return actor.addRibTickler(image);
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["ribTicklers"] });
    },
  });
}

export function useDeleteRibTickler() {
  const { actor } = useActor(createActor);
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (id: bigint) => {
      if (!actor) throw new Error("Actor not available");
      return actor.deleteRibTickler(id);
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["ribTicklers"] });
    },
  });
}

export function useUpdateSettings() {
  const { actor } = useActor(createActor);
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (newSettings: Settings) => {
      if (!actor) throw new Error("Actor not available");
      return actor.updateSettings({
        ...newSettings,
        defaultSort: sortModeToCandid(newSettings.defaultSort) as SortMode,
      });
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["settings"] });
    },
  });
}

export function useListAllPosts() {
  const { actor, isFetching } = useActor(createActor);
  return useQuery({
    queryKey: ["allPosts"],
    queryFn: async () => {
      if (!actor) return [] as Post[];
      return actor.listAllPosts();
    },
    enabled: !!actor && !isFetching,
  });
}

export function useListAllComments() {
  const { actor, isFetching } = useActor(createActor);
  return useQuery({
    queryKey: ["allComments"],
    queryFn: async () => {
      if (!actor) return [] as Comment[];
      return actor.listAllComments();
    },
    enabled: !!actor && !isFetching,
  });
}

export function useListUsers() {
  const { actor, isFetching } = useActor(createActor);
  return useQuery({
    queryKey: ["users"],
    queryFn: async () => {
      if (!actor) return [] as User[];
      return actor.listUsers();
    },
    enabled: !!actor && !isFetching,
  });
}

/* ------------------------------------------------------------------ */
/* Backup & Restore                                                    */
/* ------------------------------------------------------------------ */

/**
 * Admin-only export of the complete app content. A query, so it never mutates
 * state; the caller serializes the returned document to the downloadable file.
 * Disabled until the actor is ready, and never auto-refetched on window focus
 * because the export is an explicit admin action.
 */
export function useExportBackup() {
  const { actor, isFetching } = useActor(createActor);
  return useQuery({
    queryKey: ["backupExport"],
    queryFn: async () => {
      if (!actor) throw new Error("Backend is not ready");
      return actor.exportBackup();
    },
    enabled: !!actor && !isFetching,
    refetchOnWindowFocus: false,
  });
}

/**
 * Start a chunked restore upload. `totalBytes` is the real byte size of the
 * file, used by the backend to route the upload and validate completeness at
 * commit. The staging buffer is cleared, so this must run before any chunk.
 */
export function useBeginRestore() {
  const { actor } = useActor(createActor);
  return useMutation({
    mutationFn: async (totalBytes: bigint) => {
      if (!actor) throw new Error("Backend is not ready");
      return actor.beginRestore(totalBytes);
    },
  });
}

/**
 * Stage one chunk of the upload. Chunks must arrive in order starting at index
 * 0; the backend rejects an out-of-order or oversized chunk. Returns the
 * upload status so the caller can drive the next chunk and show progress.
 */
export function useUploadChunk() {
  const { actor } = useActor(createActor);
  return useMutation({
    mutationFn: async ({
      index,
      data,
    }: {
      index: bigint;
      data: Uint8Array;
    }) => {
      if (!actor) throw new Error("Backend is not ready");
      return actor.uploadChunk(index, data);
    },
  });
}

/**
 * Parse the staged bytes and commit the restore. Returns the backend's
 * `RestoreResult`: `#ok` reports how many records of each type were written,
 * `#err` carries the specific failure reason. On any failure the current
 * content is left unchanged.
 */
export function useCommitRestore() {
  const { actor } = useActor(createActor);
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async () => {
      if (!actor) throw new Error("Backend is not ready");
      return actor.commitRestore();
    },
    onSuccess: (result) => {
      // A successful restore replaces every record type, so every cached list
      // is stale. Only invalidate on success; a failed commit leaves state
      // unchanged.
      if (result.__kind__ === "ok") {
        queryClient.invalidateQueries({ queryKey: ["feed"] });
        queryClient.invalidateQueries({ queryKey: ["allPosts"] });
        queryClient.invalidateQueries({ queryKey: ["allComments"] });
        queryClient.invalidateQueries({ queryKey: ["categories"] });
        queryClient.invalidateQueries({ queryKey: ["users"] });
        queryClient.invalidateQueries({ queryKey: ["ribTicklers"] });
        queryClient.invalidateQueries({ queryKey: ["settings"] });
      }
    },
  });
}

/* ------------------------------------------------------------------ */
/* About page                                                          */
/* ------------------------------------------------------------------ */

/**
 * The saved About page document, in display order. Public: readable by anyone,
 * signed in or not.
 */
export function useGetAboutDocument() {
  const { actor, isFetching } = useActor(createActor);
  return useQuery({
    queryKey: ["aboutDocument"],
    queryFn: async () => {
      if (!actor) return [] as AboutDocument;
      return actor.getAboutDocument();
    },
    enabled: !!actor && !isFetching,
  });
}

/**
 * Replace the whole About page with `nodes`. Admin-only on the backend; the
 * typed `AboutSaveResult` carries either the saved count or a specific
 * rejection reason. On success the public query is invalidated so the About
 * page reflects the new content.
 */
export function useSaveAboutDocument() {
  const { actor } = useActor(createActor);
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (nodes: AboutDocument): Promise<AboutSaveResult> => {
      if (!actor) throw new Error("Backend is not ready");
      return actor.saveAboutDocument(nodes);
    },
    onSuccess: (result) => {
      if (result.__kind__ === "ok") {
        queryClient.invalidateQueries({ queryKey: ["aboutDocument"] });
      }
    },
  });
}

/**
 * Progress of the in-flight chunked upload, so the UI can show how many bytes
 * have been received. Polled only while an upload is active.
 */
export function useRestoreStatus(enabled: boolean) {
  const { actor, isFetching } = useActor(createActor);
  return useQuery({
    queryKey: ["restoreStatus"],
    queryFn: async () => {
      if (!actor) throw new Error("Backend is not ready");
      return actor.getRestoreStatus();
    },
    enabled: enabled && !!actor && !isFetching,
    refetchOnWindowFocus: false,
  });
}

/* ------------------------------------------------------------------ */
/* Contributors                                                        */
/* ------------------------------------------------------------------ */

/**
 * The canonical admin's contributor list. Contributors hold full admin access,
 * so the list is admin-only on the backend; the query is keyed plainly because
 * only an admin can read it.
 */
export function useListContributors() {
  const { actor, isFetching } = useActor(createActor);
  return useQuery({
    queryKey: ["contributors"],
    queryFn: async () => {
      if (!actor) return [] as Contributor[];
      return actor.listContributors();
    },
    enabled: !!actor && !isFetching,
  });
}

/**
 * Add a contributor by principal text. The backend refuses a third contributor
 * (cap of 2), an invalid principal, a duplicate, and any caller that is not the
 * canonical admin; the raw `ContributorResult` is returned so the caller can
 * surface the backend's own refusal reason verbatim.
 *
 * On success both the contributor list and the caller's admin status are
 * invalidated: a newly added contributor's own session then re-fetches
 * `isCallerAdmin` and gains the admin areas without a reload.
 */
export function useAddContributor() {
  const { actor } = useActor(createActor);
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (principalText: string): Promise<ContributorResult> => {
      if (!actor) throw new Error("Backend is not ready");
      return actor.addContributor(principalText);
    },
    onSuccess: (result) => {
      if (result.__kind__ === "ok") {
        queryClient.invalidateQueries({ queryKey: ["contributors"] });
        queryClient.invalidateQueries({ queryKey: ["isCallerAdmin"] });
      }
    },
  });
}

/**
 * Remove a contributor by principal text. Like add, the raw result is returned
 * so the caller can show the backend's refusal reason (not a contributor, not
 * the canonical admin) verbatim. On success the contributor list and the
 * caller's admin status are invalidated so a removed contributor's session
 * loses admin access on its next check.
 */
export function useRemoveContributor() {
  const { actor } = useActor(createActor);
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (principalText: string): Promise<ContributorResult> => {
      if (!actor) throw new Error("Backend is not ready");
      return actor.removeContributor(principalText);
    },
    onSuccess: (result) => {
      if (result.__kind__ === "ok") {
        queryClient.invalidateQueries({ queryKey: ["contributors"] });
        queryClient.invalidateQueries({ queryKey: ["isCallerAdmin"] });
      }
    },
  });
}

/* ------------------------------------------------------------------ */
/* Direct messages                                                     */
/* ------------------------------------------------------------------ */

/**
 * The signed-in caller's own conversations, newest activity first. Caller-scoped
 * on the backend, so the key includes the caller principal to keep one member's
 * conversation list from being served to the next signed-in user in a shared
 * browser.
 */
export function useListMyConversations(enabled = true) {
  const { actor, isFetching } = useActor(createActor);
  const { identity } = useAuth();
  const principal = identity?.getPrincipal().toString() ?? "anonymous";
  return useQuery({
    queryKey: ["conversations", principal],
    queryFn: async () => {
      if (!actor) return [] as ConversationSummary[];
      return actor.listMyConversations();
    },
    enabled: enabled && !!actor && !isFetching,
  });
}

/**
 * The messages in one conversation, oldest first. Keyed by conversation id so
 * opening a thread loads it on demand; the backend refuses a non-participant
 * with `#notParticipant` / `#unknownConversation`, which the page surfaces.
 */
export function useGetConversationMessages(
  conversationId: bigint | null,
  enabled = true,
) {
  const { actor, isFetching } = useActor(createActor);
  return useQuery({
    queryKey: ["conversationMessages", conversationId?.toString() ?? "none"],
    queryFn: async (): Promise<ConversationMessagesResult> => {
      if (!actor || conversationId === null) {
        return { __kind__: "err", err: MessageError.unknownConversation };
      }
      return actor.getConversationMessages(conversationId);
    },
    enabled: enabled && !!actor && !isFetching && conversationId !== null,
  });
}

/**
 * Send a message in a conversation. The raw `SendMessageResult` is returned so
 * the composer can show the backend's own refusal reason verbatim. On success
 * both the thread and the conversation list are invalidated so the new message
 * and the updated preview appear without a reload.
 */
export function useSendMessage() {
  const { actor } = useActor(createActor);
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (input: {
      conversationId: bigint;
      body: string;
    }): Promise<SendMessageResult> => {
      if (!actor) throw new Error("Backend is not ready");
      return actor.sendMessage(input.conversationId, input.body);
    },
    onSuccess: (result, input) => {
      if (result.__kind__ === "ok") {
        void queryClient.invalidateQueries({
          queryKey: ["conversationMessages", input.conversationId.toString()],
        });
        void queryClient.invalidateQueries({ queryKey: ["conversations"] });
      }
    },
  });
}

/**
 * Start (or open) the single conversation thread shared with `other`. The
 * backend returns the existing thread id when one already exists, so this is
 * safe to call for any member. On success the conversation list is invalidated
 * so a newly started thread appears.
 */
export function useStartConversation() {
  const { actor } = useActor(createActor);
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (other: Principal): Promise<StartConversationResult> => {
      if (!actor) throw new Error("Backend is not ready");
      return actor.startConversation(other);
    },
    onSuccess: (result) => {
      if (result.__kind__ === "ok") {
        void queryClient.invalidateQueries({ queryKey: ["conversations"] });
      }
    },
  });
}

/**
 * Search members by name for the recipient picker. Disabled for an empty term
 * so the picker only queries once the member has typed something.
 */
export function useSearchMembers(term: string) {
  const { actor, isFetching } = useActor(createActor);
  return useQuery({
    queryKey: ["searchMembers", term],
    queryFn: async () => {
      if (!actor) return [] as User[];
      return actor.searchMembers(term);
    },
    enabled: !!actor && !isFetching && term.trim().length > 0,
  });
}

/**
 * The signed-in caller's unread direct-message summary, read from stable
 * backend state so it survives a canister upgrade. Caller-scoped on the
 * backend, so the key includes the caller principal to keep one member's unread
 * state from being served to the next signed-in user in a shared browser.
 *
 * Enabled only when authenticated (the backend refuses an anonymous caller) and
 * refetched on mount and window focus so the navbar dot reflects current state
 * on page load and after the member returns to the tab.
 */
export function useGetMyUnreadSummary(enabled = true) {
  const { identity } = useAuth();
  const { actor, isFetching } = useActor(createActor);
  const principal = identity?.getPrincipal().toString() ?? "anonymous";
  return useQuery({
    queryKey: ["unreadSummary", principal],
    queryFn: async (): Promise<UnreadSummary> => {
      if (!actor) return { total: 0n, perConversation: [] };
      return actor.getMyUnreadSummary();
    },
    enabled: enabled && !!actor && !isFetching,
    refetchOnMount: "always",
    refetchOnWindowFocus: true,
  });
}

/**
 * Mark one conversation read for the signed-in caller. The backend returns the
 * refreshed `UnreadSummary`, so the caller can seed the cache immediately; on
 * success the unread summary and the conversation list are invalidated so the
 * navbar dot and each row's unread count update without a reload.
 */
export function useMarkConversationRead() {
  const { actor } = useActor(createActor);
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (conversationId: bigint): Promise<MarkReadResult> => {
      if (!actor) throw new Error("Backend is not ready");
      return actor.markConversationRead(conversationId);
    },
    onSuccess: (result) => {
      if (result.__kind__ === "ok") {
        queryClient.setQueryData(["unreadSummary"], result.ok);
      }
      void queryClient.invalidateQueries({ queryKey: ["unreadSummary"] });
      void queryClient.invalidateQueries({ queryKey: ["conversations"] });
    },
  });
}
