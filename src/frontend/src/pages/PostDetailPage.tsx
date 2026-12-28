import CategoryBreadcrumb from "@/components/CategoryBreadcrumb";
import CommentThread from "@/components/CommentThread";
import ErrorState from "@/components/ErrorState";
import ImageReorderList from "@/components/ImageReorderList";
import Lightbox from "@/components/Lightbox";
import VoteRail from "@/components/VoteRail";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from "@/components/ui/alert-dialog";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { useAuth } from "@/hooks/useAuth";
import * as api from "@/lib/api";
import {
  useDeleteOwnPost,
  useGetPost,
  useGetUserProfile,
  useListAllTags,
  useListCategories,
  useListTags,
  useUpdatePost,
} from "@/lib/api";
import { PostStatus } from "@/lib/backend";
import {
  findCategoryGroup,
  groupCategories,
  resolvePostTagNames,
  tagsByCategoryMap,
} from "@/lib/categories";
import { formatRelativeTime, formatStitcherName } from "@/lib/format";
import {
  MAX_POST_IMAGES,
  type StagedImage,
  createStagedImageId,
  fileToExternalBlob,
  isValidPostImageFile,
  toPostImages,
} from "@/lib/upload";
import { cn } from "@/lib/utils";
import { type PinnedPostId, resolveApiHook } from "@/types";
import { Principal } from "@icp-sdk/core/principal";
import { Link, useNavigate, useParams } from "@tanstack/react-router";
import {
  AlertCircle,
  Check,
  ExternalLink,
  ImagePlus,
  Link2,
  Loader2,
  MessageCircle,
  Pencil,
  Pin,
  PinOff,
  Trash2,
} from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";

/**
 * The pin hooks are resolved defensively from `@/lib/api` so a partially
 * mocked module (tests that mock only the hooks a page needs) does not crash
 * the page at render. In the app the real hooks are always present.
 */
type PinMutation = {
  mutate: (id: bigint, options?: { onError?: (err: unknown) => void }) => void;
  isPending: boolean;
};
type UnpinMutation = {
  mutate: (
    id: undefined,
    options?: { onError?: (err: unknown) => void },
  ) => void;
  isPending: boolean;
};
type MyPinnedPostQuery = { data: PinnedPostId | undefined };

/** Fallback used when `usePinPost` is unavailable: a no-op mutation. */
function useMissingPinPost(): PinMutation {
  return { mutate: () => {}, isPending: false };
}

/** Fallback used when `useUnpinPost` is unavailable: a no-op mutation. */
function useMissingUnpinPost(): UnpinMutation {
  return { mutate: () => {}, isPending: false };
}

/** Fallback used when `useGetMyPinnedPost` is unavailable: no pinned post. */
function useMissingMyPinnedPost(): MyPinnedPostQuery {
  return { data: null };
}

/** Resolve the real `usePinPost` when present, else the no-op fallback. */
function usePinPost(): PinMutation {
  const hook = resolveApiHook<() => PinMutation>(api, "usePinPost");
  return (hook ?? useMissingPinPost)();
}

/** Resolve the real `useUnpinPost` when present, else the no-op fallback. */
function useUnpinPost(): UnpinMutation {
  const hook = resolveApiHook<() => UnpinMutation>(api, "useUnpinPost");
  return (hook ?? useMissingUnpinPost)();
}

/** Resolve the real `useGetMyPinnedPost` when present, else the empty fallback. */
function useGetMyPinnedPost(): MyPinnedPostQuery {
  const hook = resolveApiHook<() => MyPinnedPostQuery>(
    api,
    "useGetMyPinnedPost",
  );
  return (hook ?? useMissingMyPinnedPost)();
}

/**
 * Radix Select identifies the selected item by its `value`, so two items that
 * share a value are both treated as selected and both portal their text into
 * the closed trigger — which is why a category name that exists under more than
 * one parent (e.g. "Crochet" under both Afghans and Clothing) rendered twice.
 * Each option therefore carries a unique value built from its parent context,
 * while the post still stores and saves the plain category name.
 */
const CATEGORY_VALUE_SEPARATOR = "\u0000";

function encodeCategoryValue(parent: string | null, name: string): string {
  return `${parent ?? ""}${CATEGORY_VALUE_SEPARATOR}${name}`;
}

function decodeCategoryName(value: string): string {
  const index = value.indexOf(CATEGORY_VALUE_SEPARATOR);
  return index === -1 ? value : value.slice(index + 1);
}

export default function PostDetailPage() {
  const params = useParams({ strict: false });
  const id = BigInt(params.id);
  const navigate = useNavigate();
  const { data: post, isLoading, isError, refetch } = useGetPost(id);
  const { data: author } = useGetUserProfile(
    post?.author ?? Principal.anonymous(),
  );
  const { identity } = useAuth();
  const { data: categories, isLoading: categoriesLoading } =
    useListCategories();
  const { data: allTags } = useListAllTags();
  const updatePost = useUpdatePost();
  const deletePost = useDeleteOwnPost();
  const pinPost = usePinPost();
  const unpinPost = useUnpinPost();
  const { data: myPinnedPostId } = useGetMyPinnedPost();
  const [lightboxIndex, setLightboxIndex] = useState<number | null>(null);
  const [editing, setEditing] = useState(false);
  const [title, setTitle] = useState("");
  const [body, setBody] = useState("");
  const [link, setLink] = useState("");
  const [category, setCategory] = useState("");
  const [tagIds, setTagIds] = useState<bigint[]>([]);
  const [status, setStatus] = useState<PostStatus>(PostStatus.published);
  const [editImages, setEditImages] = useState<StagedImage[]>([]);
  const [uploadProgress, setUploadProgress] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [deleteError, setDeleteError] = useState<string | null>(null);
  const [pinError, setPinError] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  // Revoke object URLs created for freshly picked files when the page unmounts,
  // so previews do not leak. Removed images are revoked in removeEditImage.
  const editImagesRef = useRef<StagedImage[]>([]);
  editImagesRef.current = editImages;
  useEffect(() => {
    return () => {
      for (const image of editImagesRef.current) {
        if (image.preview) URL.revokeObjectURL(image.preview);
      }
    };
  }, []);

  // Grouped category options with a unique value per item (parent + name), so
  // same-named sub-categories under different parents never collide. The
  // closed trigger resolves the current category name to the first matching
  // option and displays that item's text exactly once.
  const categoryGroups = useMemo(
    () => groupCategories(categories ?? [], tagsByCategoryMap(allTags ?? [])),
    [categories, allTags],
  );
  // Resolve the selected category to the top-level group that owns it. Tags are
  // keyed by the top-level category name on the backend, so a sub-category name
  // (e.g. a post stored under "Crochet") must map to its parent ("Afghans") for
  // both the tag options and the saved category to agree. `findCategoryGroup`
  // works from the category list alone, so it resolves even while tag data is
  // still loading.
  const selectedGroup = useMemo(
    () => findCategoryGroup(categoryGroups, category),
    [category, categoryGroups],
  );
  const selectedTopLevel = selectedGroup?.parent.name ?? "";

  // Fetch the selected category's tags directly, so the options appear as soon
  // as the category is chosen even before the all-tags map has loaded. Falls
  // back to the group's tags (from `allTags`) when the per-category query has
  // not resolved yet.
  const { data: selectedCategoryTags } = useListTags(selectedTopLevel);
  const selectedTags = useMemo(
    () => selectedCategoryTags ?? selectedGroup?.tags ?? [],
    [selectedCategoryTags, selectedGroup],
  );

  // The tags offered as static options derive strictly from the currently
  // selected category, mirroring the Create post form: when a category is
  // chosen, only that category's tags are shown; when none is chosen, no tag
  // options are offered.
  const tagGroups = useMemo(
    () =>
      selectedTopLevel && selectedTags.length > 0
        ? [{ name: selectedTopLevel, tags: selectedTags }]
        : [],
    [selectedTopLevel, selectedTags],
  );

  // The post's tag names, resolved from its category's tags, shown beside the
  // category breadcrumb on the display surface.
  const postTagNames = useMemo(() => {
    if (!post) return [] as string[];
    const categoryTagList =
      (allTags ?? []).find(([name]) => name === post.category)?.[1] ?? [];
    return resolvePostTagNames(post, categoryTagList);
  }, [post, allTags]);

  // Changing the category clears the previously selected tag(s) so a post never
  // carries another category's tag. The reset is unconditional: it does not
  // depend on the all-tags map being loaded or fresh, so a stale tag can never
  // survive a category change and reach updatePost. The new category's tag
  // options then render from the per-category `useListTags` query above.
  const handleCategoryChange = (next: string) => {
    setCategory(next);
    setTagIds([]);
  };

  const toggleTag = (id: bigint) => {
    setTagIds((prev) =>
      prev.some((existing) => existing === id)
        ? prev.filter((existing) => existing !== id)
        : [...prev, id],
    );
  };

  const categorySelectValue = useMemo(() => {
    if (!category) return "";
    for (const group of categoryGroups) {
      if (group.parent.name === category) {
        return encodeCategoryValue(null, group.parent.name);
      }
      for (const child of group.children) {
        if (child.name === category) {
          return encodeCategoryValue(group.parent.name, child.name);
        }
      }
    }
    return "";
  }, [category, categoryGroups]);

  if (isLoading) {
    return (
      <div data-ocid="post_detail_page" className="container py-8">
        <div className="h-8 w-2/3 animate-pulse rounded-lg bg-muted" />
        <div className="mt-4 h-64 animate-pulse rounded-2xl bg-muted" />
      </div>
    );
  }

  if (isError) {
    return (
      <div data-ocid="post_detail_page" className="container max-w-3xl py-8">
        <ErrorState
          dataOcid="post_detail.error_state"
          title="Couldn't load this post"
          description="We hit a snag fetching this post. Please try again."
          onRetry={() => void refetch()}
        />
      </div>
    );
  }

  if (!post) {
    return (
      <div data-ocid="post_detail_page" className="container py-8">
        <div className="rounded-2xl border bg-card p-8 text-center card-shadow">
          <p className="font-display text-lg font-semibold text-foreground">
            Post not found
          </p>
          <Link
            to="/"
            className="mt-2 inline-block text-primary hover:underline"
          >
            Back to feed
          </Link>
        </div>
      </div>
    );
  }

  const isAuthor =
    identity?.getPrincipal().toString() === post.author.toString();

  const startEdit = () => {
    setTitle(post.title);
    setBody(post.body);
    setLink(post.link ?? "");
    // Seed the category as the top-level group that owns the post's stored
    // category, so a post filed under a sub-category edits against the parent
    // whose tags the backend validates against.
    setCategory(
      findCategoryGroup(categoryGroups, post.category)?.parent.name ??
        post.category,
    );
    setTagIds(post.tagIds ?? []);
    setStatus(post.status);
    setEditImages(
      post.images.slice(0, MAX_POST_IMAGES).map((image) => ({
        id: createStagedImageId(image.blob.directURL),
        blob: image.blob,
        caption: image.caption,
      })),
    );
    setError(null);
    setEditing(true);
  };

  const handleEditFiles = async (files: FileList | null) => {
    if (!files) return;
    setError(null);
    const accepted: StagedImage[] = [];
    let refusedForCap = false;
    let firstError: string | null = null;
    try {
      for (const file of Array.from(files)) {
        if (editImages.length + accepted.length >= MAX_POST_IMAGES) {
          refusedForCap = true;
          break;
        }
        const validationError = isValidPostImageFile(file);
        if (validationError) {
          firstError ??= validationError;
          continue;
        }
        setUploadProgress(0);
        const blob = await fileToExternalBlob(file, (percentage) =>
          setUploadProgress(percentage),
        );
        accepted.push({
          id: createStagedImageId(),
          blob,
          preview: URL.createObjectURL(file),
        });
      }
      if (accepted.length > 0) {
        setEditImages((prev) =>
          [...prev, ...accepted].slice(0, MAX_POST_IMAGES),
        );
      }
      if (firstError) {
        setError(firstError);
      } else if (refusedForCap) {
        setError(`You can add at most ${MAX_POST_IMAGES} images per post.`);
      }
    } catch {
      setError("Upload failed. Please try again.");
    } finally {
      setUploadProgress(null);
      if (fileInputRef.current) fileInputRef.current.value = "";
    }
  };

  const removeEditImage = (index: number) => {
    setEditImages((prev) => {
      const target = prev[index];
      if (target?.preview) URL.revokeObjectURL(target.preview);
      return prev.filter((_, i) => i !== index);
    });
  };

  const handleSaveEdit = (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    // A draft may be saved with an empty title, body, or category. Publishing
    // still requires the required fields, so the checks below only run when the
    // author is publishing.
    if (status === PostStatus.published) {
      if (!title.trim()) {
        setError("Please add a title for your post.");
        return;
      }
      if (!body.trim() && !link.trim()) {
        setError("Add some text or a link to share with the community.");
        return;
      }
      if (!category) {
        setError("Please choose a category for your post.");
        return;
      }
    }

    // Send the top-level category that owns the selected one, since the backend
    // keys tags by the top-level category name. Prune tagIds to that category's
    // tags so no foreign tag reaches updatePost. When the per-category tags have
    // not resolved yet, fall back to the group's tags from the all-tags map; if
    // neither source is available, submit no tags rather than risk a foreign one.
    const saveCategory = selectedGroup?.parent.name ?? category;
    const allowedTagIds = new Set(
      (selectedCategoryTags ?? selectedGroup?.tags ?? []).map((tag) =>
        tag.id.toString(),
      ),
    );
    const finalTagIds = tagIds.filter((id) => allowedTagIds.has(id.toString()));

    updatePost.mutate(
      {
        id: post.id,
        input: {
          title: title.trim(),
          body: body.trim(),
          link: link.trim() ? link.trim() : undefined,
          category: saveCategory,
          tagIds: finalTagIds,
          status,
          images: toPostImages(editImages),
        },
      },
      {
        onSuccess: () => setEditing(false),
        onError: (err) =>
          setError(
            err instanceof Error
              ? err.message
              : "Something went wrong saving your post.",
          ),
      },
    );
  };

  const handleDelete = () => {
    setDeleteError(null);
    deletePost.mutate(post.id, {
      onSuccess: () => navigate({ to: "/", search: { q: "" } }),
      onError: (err) =>
        setDeleteError(
          err instanceof Error
            ? err.message
            : "Couldn't delete this post. Please try again.",
        ),
    });
  };

  const isPinned =
    myPinnedPostId !== null &&
    myPinnedPostId !== undefined &&
    myPinnedPostId === post.id;

  const handleTogglePin = () => {
    setPinError(null);
    const onError = (err: unknown) =>
      setPinError(
        err instanceof Error
          ? err.message
          : "Couldn't update the pinned post. Please try again.",
      );
    if (isPinned) {
      unpinPost.mutate(undefined, { onError });
    } else {
      pinPost.mutate(post.id, { onError });
    }
  };

  const images = post.images.slice(0, 4);
  const authorName = author?.username ?? post.author.toString().slice(0, 8);
  const displayName = formatStitcherName(authorName);

  return (
    <div data-ocid="post_detail_page" className="container max-w-3xl py-8">
      {editing ? (
        <form
          onSubmit={handleSaveEdit}
          className="card-shadow space-y-6 rounded-2xl border bg-card p-6 sm:p-8"
        >
          <div>
            <h1 className="font-display text-2xl font-semibold text-foreground">
              Edit post
            </h1>
            <p className="mt-1 text-sm text-muted-foreground">
              Update the details of your post.
            </p>
          </div>

          <div className="space-y-2">
            <Label htmlFor="edit-post-title">Title</Label>
            <Input
              id="edit-post-title"
              data-ocid="edit_post.title_input"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="Give your post a clear title"
              maxLength={200}
            />
          </div>

          <div className="space-y-2">
            <Label htmlFor="edit-post-body">Body</Label>
            <Textarea
              id="edit-post-body"
              data-ocid="edit_post.body_input"
              value={body}
              onChange={(e) => setBody(e.target.value)}
              placeholder="Tell the community about your project, pattern, or idea…"
              rows={6}
            />
          </div>

          <div className="space-y-2">
            <Label htmlFor="edit-post-link">Link (optional)</Label>
            <div className="relative">
              <Link2 className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
              <Input
                id="edit-post-link"
                data-ocid="edit_post.link_input"
                value={link}
                onChange={(e) => setLink(e.target.value)}
                placeholder="https://…"
                className="pl-9"
                type="url"
              />
            </div>
          </div>

          <div className="space-y-2">
            <Label htmlFor="edit-post-category">Category</Label>
            <Select
              value={categorySelectValue}
              onValueChange={(value) =>
                handleCategoryChange(decodeCategoryName(value))
              }
            >
              <SelectTrigger
                id="edit-post-category"
                data-ocid="edit_post.category_select"
                className="w-full"
              >
                <SelectValue placeholder="Choose a category" />
              </SelectTrigger>
              <SelectContent
                position="popper"
                className="motion-safe:animate-elastic-bounce max-h-[min(60vh,var(--radix-select-content-available-height))] overflow-y-auto overscroll-contain"
              >
                {categoriesLoading ? (
                  <SelectItem value="__loading" disabled>
                    Loading categories…
                  </SelectItem>
                ) : categoryGroups.length > 0 ? (
                  categoryGroups.map((group) => (
                    <SelectGroup key={group.parent.name}>
                      <SelectItem
                        value={encodeCategoryValue(null, group.parent.name)}
                        className="text-base font-semibold text-foreground"
                      >
                        {group.parent.name}
                      </SelectItem>
                    </SelectGroup>
                  ))
                ) : (
                  <SelectItem value="__none" disabled>
                    No categories available
                  </SelectItem>
                )}
              </SelectContent>
            </Select>
          </div>

          <div className="space-y-2">
            <Label>Tags (optional)</Label>
            {tagGroups.length > 0 ? (
              <div
                data-ocid="edit_post.tag_toggles"
                className="space-y-3 rounded-xl border border-input bg-background p-3"
              >
                {tagGroups.map((group) => (
                  <div key={group.name} className="space-y-1.5">
                    {!category && (
                      <p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">
                        {group.name}
                      </p>
                    )}
                    <div className="flex flex-wrap gap-2">
                      {group.tags.map((tag) => {
                        const active = tagIds.some((id) => id === tag.id);
                        return (
                          <button
                            key={tag.id.toString()}
                            type="button"
                            aria-pressed={active}
                            data-ocid={`edit_post.tag_toggle.${tag.id.toString()}`}
                            onClick={() => toggleTag(tag.id)}
                            className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-sm font-medium transition-colors ${
                              active
                                ? "border-primary bg-primary text-primary-foreground"
                                : "border-input bg-background text-muted-foreground hover:border-primary hover:text-primary"
                            }`}
                          >
                            {active && <Check className="size-3.5" />}
                            {tag.name}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                ))}
              </div>
            ) : (
              <p
                data-ocid="edit_post.tags_empty_state"
                className="text-sm text-muted-foreground"
              >
                {category
                  ? "This category has no tags yet."
                  : "No tags are available yet."}
              </p>
            )}
          </div>

          <div className="space-y-2">
            <Label htmlFor="edit-post-status">Status</Label>
            <Select
              value={status}
              onValueChange={(value) => setStatus(value as PostStatus)}
            >
              <SelectTrigger
                id="edit-post-status"
                data-ocid="edit_post.status_select"
                className="w-full"
              >
                <SelectValue placeholder="Choose a status" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value={PostStatus.published}>Published</SelectItem>
                <SelectItem value={PostStatus.draft}>Draft</SelectItem>
              </SelectContent>
            </Select>
            <p className="text-sm text-muted-foreground">
              Drafts stay private to you and never appear in the feed.
            </p>
          </div>

          <div className="space-y-2">
            <Label>
              Images ({editImages.length}/{MAX_POST_IMAGES})
            </Label>
            <ImageReorderList
              images={editImages}
              onChange={setEditImages}
              onRemove={removeEditImage}
              ocidPrefix="edit_post"
              label="Post images"
              disabled={updatePost.isPending}
            />
            {editImages.length < MAX_POST_IMAGES && (
              <label
                data-ocid="edit_post.upload_button"
                className="flex w-full cursor-pointer items-center justify-center gap-2 rounded-xl border-2 border-dashed border-border bg-background px-4 py-3 text-sm font-medium text-muted-foreground transition-colors hover:border-primary hover:text-primary focus-within:border-primary focus-within:text-primary focus-within:ring-2 focus-within:ring-ring"
              >
                <ImagePlus className="size-5" />
                Add image
                <input
                  ref={fileInputRef}
                  type="file"
                  accept="image/*"
                  multiple
                  className="sr-only"
                  onChange={(e) => void handleEditFiles(e.target.files)}
                />
              </label>
            )}
            {uploadProgress !== null && (
              <div
                data-ocid="edit_post.upload_progress"
                role="progressbar"
                tabIndex={-1}
                aria-label="Uploading image"
                aria-valuemin={0}
                aria-valuemax={100}
                aria-valuenow={Math.round(uploadProgress)}
                className="h-1.5 w-full overflow-hidden rounded-full bg-muted"
              >
                <div
                  className="progress-shimmer h-full rounded-full"
                  style={{ width: `${Math.max(4, uploadProgress)}%` }}
                />
              </div>
            )}
            <p className="text-xs text-muted-foreground">
              Up to {MAX_POST_IMAGES} images per post.
            </p>
          </div>

          {error && (
            <p
              data-ocid="edit_post.error_state"
              className="rounded-lg border border-destructive/30 bg-destructive/10 px-3 py-2 text-sm text-destructive"
            >
              {error}
            </p>
          )}

          <div className="flex items-center justify-end gap-3 pt-2">
            <Button
              type="button"
              variant="ghost"
              data-ocid="edit_post.cancel_button"
              onClick={() => setEditing(false)}
            >
              Cancel
            </Button>
            <Button
              type="submit"
              data-ocid="edit_post.save_button"
              className="rounded-full bg-primary text-primary-foreground"
              disabled={updatePost.isPending}
            >
              {updatePost.isPending ? (
                <>
                  <Loader2 className="size-4 animate-spin" />
                  Saving…
                </>
              ) : (
                "Save changes"
              )}
            </Button>
          </div>
        </form>
      ) : (
        <article className="overflow-hidden rounded-2xl border bg-card card-shadow">
          <div className="flex">
            <VoteRail postId={post.id} score={post.score} />

            <div className="min-w-0 flex-1 p-6">
              <div className="mb-3 flex flex-wrap items-center gap-2">
                <CategoryBreadcrumb
                  category={post.category}
                  tags={postTagNames}
                />
              </div>

              <h1 className="font-display text-2xl font-semibold leading-tight text-foreground sm:text-3xl">
                {post.title}
              </h1>

              <div className="mt-3 flex flex-wrap items-center gap-x-3 gap-y-1 text-sm text-muted-foreground">
                <Link
                  to="/user/$username"
                  params={{ username: authorName }}
                  search={{}}
                  className="text-primary hover:underline"
                >
                  u/{displayName}
                </Link>
                <span aria-hidden="true">·</span>
                <span>{formatRelativeTime(post.createdAt)}</span>
                <span aria-hidden="true">·</span>
                <span className="inline-flex items-center gap-1">
                  <MessageCircle className="size-3.5" />
                  {Number(post.commentCount)} comments
                </span>
              </div>

              {isAuthor && (
                <div className="mt-4 flex items-center gap-2">
                  {post.status === PostStatus.published && (
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      data-ocid={
                        isPinned
                          ? "post_detail.unpin_button"
                          : "post_detail.pin_button"
                      }
                      onClick={handleTogglePin}
                      disabled={pinPost.isPending || unpinPost.isPending}
                    >
                      {pinPost.isPending || unpinPost.isPending ? (
                        <Loader2 className="size-4 animate-spin" />
                      ) : isPinned ? (
                        <PinOff className="size-4" />
                      ) : (
                        <Pin className="size-4" />
                      )}
                      {isPinned ? "Unpin" : "Pin"}
                    </Button>
                  )}
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    data-ocid="post_detail.edit_button"
                    onClick={startEdit}
                  >
                    <Pencil className="size-4" />
                    Edit
                  </Button>
                  <AlertDialog>
                    <AlertDialogTrigger asChild>
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        data-ocid="post_detail.delete_button"
                        className="text-destructive hover:bg-destructive/10 hover:text-destructive"
                      >
                        <Trash2 className="size-4" />
                        Delete
                      </Button>
                    </AlertDialogTrigger>
                    <AlertDialogContent>
                      <AlertDialogHeader>
                        <AlertDialogTitle>Delete post?</AlertDialogTitle>
                        <AlertDialogDescription>
                          This will permanently remove this post and all of its
                          comments. This action cannot be undone.
                        </AlertDialogDescription>
                      </AlertDialogHeader>
                      <AlertDialogFooter>
                        <AlertDialogCancel data-ocid="post_detail.cancel_delete_button">
                          Cancel
                        </AlertDialogCancel>
                        <AlertDialogAction
                          data-ocid="post_detail.confirm_delete_button"
                          className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
                          onClick={handleDelete}
                        >
                          Delete
                        </AlertDialogAction>
                      </AlertDialogFooter>
                    </AlertDialogContent>
                  </AlertDialog>
                </div>
              )}

              {pinError && (
                <p
                  data-ocid="post_detail.pin_error_state"
                  className="mt-4 flex items-start gap-2 rounded-lg border border-destructive/30 bg-destructive/10 px-3 py-2 text-sm text-destructive"
                >
                  <AlertCircle className="mt-0.5 size-4 shrink-0" />
                  <span className="min-w-0-safe break-safe">{pinError}</span>
                </p>
              )}

              {deleteError && (
                <p
                  data-ocid="post_detail.delete_error_state"
                  className="mt-4 flex items-start gap-2 rounded-lg border border-destructive/30 bg-destructive/10 px-3 py-2 text-sm text-destructive"
                >
                  <AlertCircle className="mt-0.5 size-4 shrink-0" />
                  <span className="min-w-0-safe break-safe">{deleteError}</span>
                </p>
              )}

              {/* Body always renders, regardless of whether a link is present */}
              <p className="mt-6 whitespace-pre-wrap break-words text-foreground">
                {post.body}
              </p>

              {/* Link preview (shown in addition to the body when a link exists) */}
              {post.link && (
                <a
                  href={post.link}
                  target="_blank"
                  rel="noopener noreferrer"
                  data-ocid="post_detail.link_preview"
                  className="mt-6 flex items-center gap-3 rounded-xl border bg-muted/40 p-4 transition-colors hover:bg-muted/60"
                >
                  <span className="flex size-10 shrink-0 items-center justify-center rounded-lg bg-accent/20 text-accent">
                    <Link2 className="size-5" />
                  </span>
                  <span className="min-w-0">
                    <span className="block truncate font-medium text-foreground">
                      {post.link}
                    </span>
                    <span className="inline-flex items-center gap-1 text-sm text-muted-foreground">
                      Open link <ExternalLink className="size-3.5" />
                    </span>
                  </span>
                </a>
              )}

              {/* Image gallery (up to 4 images, in saved order, with captions) */}
              {images.length > 0 && (
                <div
                  data-ocid="post_detail.gallery"
                  className={cn(
                    "mt-6 grid gap-3",
                    images.length === 1 ? "grid-cols-1" : "grid-cols-2",
                  )}
                >
                  {images.map((image, i) => (
                    <figure key={image.blob.directURL} className="min-w-0">
                      <button
                        data-ocid={`post_detail.thumbnail.${i + 1}`}
                        type="button"
                        onClick={() => setLightboxIndex(i)}
                        className={cn(
                          "group relative block w-full overflow-hidden rounded-xl bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                          images.length === 1
                            ? "aspect-video"
                            : "aspect-square",
                        )}
                      >
                        <img
                          src={image.blob.directURL}
                          alt={
                            image.caption?.trim() ||
                            `${post.title} thumbnail ${i + 1}`
                          }
                          className="size-full object-cover transition-transform duration-300 motion-safe:group-hover:scale-105"
                        />
                      </button>
                      {image.caption?.trim() ? (
                        <figcaption
                          data-ocid={`post_detail.caption.${i + 1}`}
                          className="mt-1.5 break-words text-sm text-muted-foreground"
                        >
                          {image.caption.trim()}
                        </figcaption>
                      ) : null}
                    </figure>
                  ))}
                </div>
              )}
            </div>
          </div>
        </article>
      )}

      <CommentThread postId={post.id} />

      {lightboxIndex !== null && (
        <Lightbox
          images={images}
          initialIndex={lightboxIndex}
          onClose={() => setLightboxIndex(null)}
        />
      )}
    </div>
  );
}
