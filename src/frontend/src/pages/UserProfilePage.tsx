import CategoryBreadcrumb from "@/components/CategoryBreadcrumb";
import ErrorState from "@/components/ErrorState";
import ImageReorderList from "@/components/ImageReorderList";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Textarea } from "@/components/ui/textarea";
import { useAuth } from "@/hooks/useAuth";
import * as api from "@/lib/api";
import {
  useDeleteOwnComment,
  useDeleteOwnPost,
  useGetCallerUserProfile,
  useGetMyDrafts,
  useListAllTags,
  useListCategories,
  useSaveCallerProfile,
  useUpdateComment,
  useUpdatePost,
} from "@/lib/api";
import { createActor } from "@/lib/backend";
import type {
  Comment,
  ExternalBlob,
  Post,
  UpdatePostInput,
} from "@/lib/backend";
import { PostStatus } from "@/lib/backend";
import { resolvePostTagNames } from "@/lib/categories";
import { formatStitcherName } from "@/lib/format";
import {
  MAX_POST_IMAGES,
  type StagedImage,
  createStagedImageId,
  fileToExternalBlob,
  isValidAvatarFile,
  isValidImageFile,
  toPostImages,
} from "@/lib/upload";
import {
  type PinnedPostId,
  type ProfileSort,
  type ProfileTab,
  parseProfileSort,
  parseProfileTab,
  resolveApiHook,
} from "@/types";
import { useActor } from "@caffeineai/core-infrastructure";
import { Principal } from "@icp-sdk/core/principal";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Link, useParams, useRouter } from "@tanstack/react-router";
import {
  AlertCircle,
  ArrowDownWideNarrow,
  ArrowUp,
  ArrowUpWideNarrow,
  CalendarDays,
  Camera,
  ImagePlus,
  Loader2,
  MessageSquare,
  Pencil,
  Pin,
  PinOff,
  Save,
  Sparkles,
  Trash2,
  Trophy,
  X,
} from "lucide-react";
import { useMemo, useRef, useState } from "react";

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
type PinnedPostQuery = { data: PinnedPostId | undefined };

/** Fallback used when `usePinPost` is unavailable: a no-op mutation. */
function useMissingPinPost(): PinMutation {
  return { mutate: () => {}, isPending: false };
}

/** Fallback used when `useUnpinPost` is unavailable: a no-op mutation. */
function useMissingUnpinPost(): UnpinMutation {
  return { mutate: () => {}, isPending: false };
}

/** Fallback used when `useGetPinnedPost` is unavailable: no pinned post. */
function useMissingPinnedPost(): PinnedPostQuery {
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

/** Resolve the real `useGetPinnedPost` when present, else the empty fallback. */
function useGetPinnedPost(author: Principal): PinnedPostQuery {
  const hook = resolveApiHook<(author: Principal) => PinnedPostQuery>(
    api,
    "useGetPinnedPost",
  );
  return (hook ?? useMissingPinnedPost)(author);
}

/** Maximum length of a profile description, matching the backend cap. */
const MAX_PROFILE_DESCRIPTION = 500;

function formatDate(ns: bigint): string {
  const ms = Number(ns / 1_000_000n);
  return new Intl.DateTimeFormat("en-US", {
    month: "long",
    day: "numeric",
    year: "numeric",
  }).format(new Date(ms));
}

function formatKlout(klout: bigint): string {
  const n = Number(klout);
  if (n >= 1_000_000) return `${(n / 1_000_000).toFixed(1)}M`;
  if (n >= 1_000) return `${(n / 1_000).toFixed(1)}k`;
  return String(n);
}

/** Read the `?sort=` param from the current URL, defaulting to newest. */
function readSortFromUrl(): ProfileSort {
  return parseProfileSort(
    new URLSearchParams(window.location.search).get("sort"),
  );
}

/** Read the `?tab=` param from the current URL, defaulting to posts. */
function readTabFromUrl(): ProfileTab {
  return parseProfileTab(
    new URLSearchParams(window.location.search).get("tab"),
  );
}

/**
 * One row in the author's own Posts list. A post and a draft are the same
 * record distinguished only by `status`, so this single row edits both: the
 * Publish/Draft control is seeded from the item's current status and rendered
 * unconditionally for the author, and saving applies the chosen status through
 * the unified `updatePost` path. A draft may be saved with an empty title,
 * body, or category; publishing still requires the required fields and shows a
 * clear reason when they are missing.
 */
function PostRow({
  post,
  index,
  isPinned,
}: {
  post: Post;
  index: number;
  isPinned: boolean;
}) {
  const { identity } = useAuth();
  const { data: categories } = useListCategories();
  const { data: allTags } = useListAllTags();
  const updatePost = useUpdatePost();
  const deletePost = useDeleteOwnPost();
  const pinPost = usePinPost();
  const unpinPost = useUnpinPost();
  const queryClient = useQueryClient();

  const isAuthor =
    !!identity && identity.getPrincipal().toString() === post.author.toString();

  // The post's tag names, resolved from its category's tags, shown beside the
  // category breadcrumb on the profile's post row.
  const postTagNames = useMemo(() => {
    const categoryTagList =
      (allTags ?? []).find(([name]) => name === post.category)?.[1] ?? [];
    return resolvePostTagNames(post, categoryTagList);
  }, [post, allTags]);

  const [editing, setEditing] = useState(false);
  const [title, setTitle] = useState("");
  const [body, setBody] = useState("");
  const [link, setLink] = useState("");
  const [category, setCategory] = useState("");
  const [status, setStatus] = useState<PostStatus>(post.status);
  const [images, setImages] = useState<StagedImage[]>([]);
  const [uploadProgress, setUploadProgress] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [deleteError, setDeleteError] = useState<string | null>(null);
  const [pinError, setPinError] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const startEditing = () => {
    setTitle(post.title);
    setBody(post.body);
    setLink(post.link ?? "");
    setCategory(post.category);
    setStatus(post.status);
    setImages(
      post.images.slice(0, MAX_POST_IMAGES).map((image) => ({
        id: createStagedImageId(image.blob.directURL),
        blob: image.blob,
        caption: image.caption,
      })),
    );
    setError(null);
    setEditing(true);
  };

  const cancelEditing = () => {
    setImages((prev) => {
      for (const image of prev) {
        if (image.preview) URL.revokeObjectURL(image.preview);
      }
      return [];
    });
    setEditing(false);
    setError(null);
  };

  const handleFiles = async (files: FileList | null) => {
    if (!files) return;
    setError(null);
    const accepted: StagedImage[] = [];
    let refusedForCap = false;
    let firstError: string | null = null;
    try {
      for (const file of Array.from(files)) {
        if (images.length + accepted.length >= MAX_POST_IMAGES) {
          refusedForCap = true;
          break;
        }
        const validationError = isValidImageFile(file);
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
        setImages((prev) => [...prev, ...accepted].slice(0, MAX_POST_IMAGES));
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

  const removeImage = (index: number) => {
    setImages((prev) => {
      const target = prev[index];
      if (target?.preview) URL.revokeObjectURL(target.preview);
      return prev.filter((_, i) => i !== index);
    });
  };

  const handleSave = () => {
    setError(null);
    // Publishing requires the required fields; saving as a draft does not.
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
    const input: UpdatePostInput = {
      title: title.trim(),
      body: body.trim(),
      link: link.trim() ? link.trim() : undefined,
      category,
      // The profile page has no tag picker; preserve the post's existing tags.
      tagIds: post.tagIds ?? [],
      status,
      images: toPostImages(images),
    };
    updatePost.mutate(
      { id: post.id, input },
      {
        onSuccess: () => setEditing(false),
        onError: (err) =>
          setError(
            err instanceof Error ? err.message : "Could not update the post.",
          ),
      },
    );
  };

  const handleDelete = () => {
    if (!window.confirm("Delete this post? This can't be undone.")) return;
    setDeleteError(null);
    deletePost.mutate(post.id, {
      onSuccess: () => {
        queryClient.invalidateQueries({ queryKey: ["postsByAuthor"] });
        queryClient.invalidateQueries({ queryKey: ["myDrafts"] });
      },
      onError: (err) =>
        setDeleteError(
          err instanceof Error
            ? err.message
            : "Couldn't delete this post. Please try again.",
        ),
    });
  };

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

  if (editing) {
    return (
      <div
        data-ocid={`profile.post.item.${index}`}
        className="rounded-xl border bg-card p-4 transition-smooth"
      >
        <div className="space-y-3">
          <div className="space-y-2">
            <Label htmlFor={`post-status-${post.id}`}>Status</Label>
            <Select
              value={status}
              onValueChange={(value) => {
                setStatus(value as PostStatus);
                if (error) setError(null);
              }}
            >
              <SelectTrigger
                id={`post-status-${post.id}`}
                data-ocid={`profile.post.status_select.${index}`}
              >
                <SelectValue placeholder="Choose a status" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value={PostStatus.published}>Published</SelectItem>
                <SelectItem value={PostStatus.draft}>Draft</SelectItem>
              </SelectContent>
            </Select>
            <p className="text-xs text-muted-foreground">
              {status === PostStatus.draft
                ? "Drafts are private to you until you publish them."
                : "Published posts are visible to everyone."}
            </p>
          </div>
          <div className="space-y-2">
            <Label htmlFor={`post-title-${post.id}`}>Title</Label>
            <Input
              id={`post-title-${post.id}`}
              data-ocid={`profile.post.title_input.${index}`}
              value={title}
              onChange={(e) => {
                setTitle(e.target.value);
                if (error) setError(null);
              }}
              maxLength={200}
            />
          </div>
          <div className="space-y-2">
            <Label htmlFor={`post-body-${post.id}`}>Body</Label>
            <Textarea
              id={`post-body-${post.id}`}
              data-ocid={`profile.post.body_input.${index}`}
              value={body}
              onChange={(e) => {
                setBody(e.target.value);
                if (error) setError(null);
              }}
              rows={4}
            />
          </div>
          <div className="space-y-2">
            <Label htmlFor={`post-link-${post.id}`}>Link</Label>
            <Input
              id={`post-link-${post.id}`}
              data-ocid={`profile.post.link_input.${index}`}
              value={link}
              onChange={(e) => {
                setLink(e.target.value);
                if (error) setError(null);
              }}
              placeholder="https://…"
            />
          </div>
          <div className="space-y-2">
            <Label htmlFor={`post-category-${post.id}`}>Category</Label>
            <Select value={category} onValueChange={setCategory}>
              <SelectTrigger
                id={`post-category-${post.id}`}
                data-ocid={`profile.post.category_select.${index}`}
              >
                <SelectValue placeholder="Choose a category" />
              </SelectTrigger>
              <SelectContent
                position="popper"
                className="motion-safe:animate-elastic-bounce max-h-[min(60vh,var(--radix-select-content-available-height))] overflow-y-auto overscroll-contain"
              >
                {categories?.map((cat) => (
                  <SelectItem key={cat.name} value={cat.name}>
                    {cat.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div className="space-y-2">
            <Label>
              Images ({images.length}/{MAX_POST_IMAGES})
            </Label>
            <ImageReorderList
              images={images}
              onChange={setImages}
              onRemove={removeImage}
              ocidPrefix={`profile.post.${index}`}
              label="Post images"
              disabled={updatePost.isPending}
            />
            {images.length < MAX_POST_IMAGES && (
              <button
                type="button"
                data-ocid={`profile.post.upload_button.${index}`}
                onClick={() => fileInputRef.current?.click()}
                className="flex w-full items-center justify-center gap-2 rounded-xl border-2 border-dashed border-border bg-background px-4 py-3 text-sm font-medium text-muted-foreground transition-colors hover:border-primary hover:text-primary"
              >
                <ImagePlus className="size-5" />
                Add image
              </button>
            )}
            <input
              ref={fileInputRef}
              type="file"
              accept="image/*"
              multiple
              className="hidden"
              onChange={(e) => void handleFiles(e.target.files)}
            />
            {uploadProgress !== null && (
              <div
                data-ocid={`profile.post.upload_progress.${index}`}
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
              data-ocid={`profile.post.edit_error_state.${index}`}
              className="rounded-lg border border-destructive/30 bg-destructive/10 px-3 py-2 text-sm text-destructive"
            >
              {error}
            </p>
          )}
          <div className="flex flex-wrap gap-2">
            <Button
              type="button"
              data-ocid={`profile.post.save_button.${index}`}
              onClick={handleSave}
              disabled={updatePost.isPending}
              className="rounded-full bg-primary text-primary-foreground"
            >
              {updatePost.isPending ? (
                <>
                  <Loader2 className="size-4 animate-spin" />
                  Saving…
                </>
              ) : (
                <>
                  <Save className="size-4" />
                  Save
                </>
              )}
            </Button>
            <Button
              type="button"
              variant="ghost"
              data-ocid={`profile.post.cancel_button.${index}`}
              onClick={cancelEditing}
              disabled={updatePost.isPending}
            >
              <X className="size-4" />
              Cancel
            </Button>
          </div>
        </div>
      </div>
    );
  }

  const isDraft = post.status === PostStatus.draft;
  const pinPending = pinPost.isPending || unpinPost.isPending;

  return (
    <div
      data-ocid={`profile.post.item.${index}`}
      className={`group flex items-start gap-4 rounded-xl border bg-card p-4 transition-smooth hover:border-primary/40 hover:shadow-sm ${
        isPinned ? "border-primary/50 ring-1 ring-primary/20" : ""
      }`}
    >
      <div className="flex flex-col items-center gap-1 rounded-lg bg-muted px-2 py-1.5 text-muted-foreground">
        <ArrowUp className="size-4 text-primary" />
        <span className="text-sm font-semibold text-foreground">
          {formatKlout(post.score)}
        </span>
      </div>
      <div className="min-w-0 flex-1">
        {isDraft ? (
          <h3 className="truncate font-display text-lg font-semibold text-foreground">
            {post.title.trim() ? post.title : "Untitled draft"}
          </h3>
        ) : (
          <Link
            to="/post/$id"
            params={{ id: String(post.id) }}
            className="block"
          >
            <h3 className="truncate font-display text-lg font-semibold text-foreground group-hover:text-primary">
              {post.title}
            </h3>
          </Link>
        )}
        <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-sm text-muted-foreground">
          {isPinned && (
            <Badge
              data-ocid={`profile.post.pinned_badge.${index}`}
              variant="secondary"
              className="rounded-full bg-primary/15 text-primary"
            >
              <Pin className="size-3" />
              Pinned
            </Badge>
          )}
          {isDraft && (
            <Badge
              variant="secondary"
              className="rounded-full bg-muted text-muted-foreground"
            >
              Draft
            </Badge>
          )}
          {post.category.trim() ? (
            <CategoryBreadcrumb category={post.category} tags={postTagNames} />
          ) : (
            <Badge
              variant="secondary"
              className="rounded-full bg-accent/15 text-accent-foreground"
            >
              No category
            </Badge>
          )}
          {!isDraft && (
            <span className="inline-flex items-center gap-1">
              <MessageSquare className="size-3.5" />
              {formatKlout(post.commentCount)} comments
            </span>
          )}
          <span>{formatDate(post.createdAt)}</span>
        </div>
        {isAuthor && (
          <div className="mt-3 flex flex-wrap gap-2">
            {!isDraft && (
              <Button
                type="button"
                variant="outline"
                size="sm"
                data-ocid={
                  isPinned
                    ? `profile.post.unpin_button.${index}`
                    : `profile.post.pin_button.${index}`
                }
                onClick={handleTogglePin}
                disabled={pinPending}
                className="rounded-full"
              >
                {pinPending ? (
                  <Loader2 className="size-3.5 animate-spin" />
                ) : isPinned ? (
                  <PinOff className="size-3.5" />
                ) : (
                  <Pin className="size-3.5" />
                )}
                {isPinned ? "Unpin" : "Pin"}
              </Button>
            )}
            <Button
              type="button"
              variant="outline"
              size="sm"
              data-ocid={`profile.post.edit_button.${index}`}
              onClick={startEditing}
              className="rounded-full"
            >
              <Pencil className="size-3.5" />
              Edit
            </Button>
            <Button
              type="button"
              variant="outline"
              size="sm"
              data-ocid={`profile.post.delete_button.${index}`}
              onClick={handleDelete}
              disabled={deletePost.isPending}
              className="rounded-full text-destructive hover:bg-destructive/10 hover:text-destructive"
            >
              {deletePost.isPending ? (
                <Loader2 className="size-3.5 animate-spin" />
              ) : (
                <Trash2 className="size-3.5" />
              )}
              Delete
            </Button>
          </div>
        )}
        {pinError && (
          <p
            data-ocid={`profile.post.pin_error_state.${index}`}
            className="mt-3 flex items-start gap-2 rounded-lg border border-destructive/30 bg-destructive/10 px-3 py-2 text-sm text-destructive"
          >
            <AlertCircle className="mt-0.5 size-4 shrink-0" />
            <span className="min-w-0-safe break-safe">{pinError}</span>
          </p>
        )}
        {deleteError && (
          <p
            data-ocid={`profile.post.delete_error_state.${index}`}
            className="mt-3 flex items-start gap-2 rounded-lg border border-destructive/30 bg-destructive/10 px-3 py-2 text-sm text-destructive"
          >
            <AlertCircle className="mt-0.5 size-4 shrink-0" />
            <span className="min-w-0-safe break-safe">{deleteError}</span>
          </p>
        )}
      </div>
    </div>
  );
}

function CommentRow({ comment, index }: { comment: Comment; index: number }) {
  const { identity } = useAuth();
  const updateComment = useUpdateComment();
  const deleteComment = useDeleteOwnComment();
  const queryClient = useQueryClient();

  const isAuthor =
    !!identity &&
    identity.getPrincipal().toString() === comment.author.toString();

  const [editing, setEditing] = useState(false);
  const [body, setBody] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [deleteError, setDeleteError] = useState<string | null>(null);

  const startEditing = () => {
    setBody(comment.body);
    setError(null);
    setEditing(true);
  };

  const cancelEditing = () => {
    setEditing(false);
    setError(null);
  };

  const handleSave = () => {
    setError(null);
    if (!body.trim()) {
      setError("Comment can't be empty.");
      return;
    }
    updateComment.mutate(
      { commentId: comment.id, body: body.trim() },
      {
        onSuccess: () => setEditing(false),
        onError: (err) =>
          setError(
            err instanceof Error
              ? err.message
              : "Could not update the comment.",
          ),
      },
    );
  };

  const handleDelete = () => {
    if (!window.confirm("Delete this comment? This can't be undone.")) return;
    setDeleteError(null);
    deleteComment.mutate(comment.id, {
      onSuccess: () => {
        queryClient.invalidateQueries({ queryKey: ["commentsByAuthor"] });
      },
      onError: (err) =>
        setDeleteError(
          err instanceof Error
            ? err.message
            : "Couldn't delete this comment. Please try again.",
        ),
    });
  };

  if (editing) {
    return (
      <div
        data-ocid={`profile.comment.item.${index}`}
        className="rounded-xl border bg-card p-4 transition-smooth"
      >
        <div className="space-y-3">
          <div className="space-y-2">
            <Label htmlFor={`comment-body-${comment.id}`}>Comment</Label>
            <Textarea
              id={`comment-body-${comment.id}`}
              data-ocid={`profile.comment.body_input.${index}`}
              value={body}
              onChange={(e) => {
                setBody(e.target.value);
                if (error) setError(null);
              }}
              rows={3}
            />
          </div>
          {error && (
            <p
              data-ocid={`profile.comment.edit_error_state.${index}`}
              className="rounded-lg border border-destructive/30 bg-destructive/10 px-3 py-2 text-sm text-destructive"
            >
              {error}
            </p>
          )}
          <div className="flex flex-wrap gap-2">
            <Button
              type="button"
              data-ocid={`profile.comment.save_button.${index}`}
              onClick={handleSave}
              disabled={updateComment.isPending}
              className="rounded-full bg-primary text-primary-foreground"
            >
              {updateComment.isPending ? (
                <>
                  <Loader2 className="size-4 animate-spin" />
                  Saving…
                </>
              ) : (
                <>
                  <Save className="size-4" />
                  Save
                </>
              )}
            </Button>
            <Button
              type="button"
              variant="ghost"
              data-ocid={`profile.comment.cancel_button.${index}`}
              onClick={cancelEditing}
              disabled={updateComment.isPending}
            >
              <X className="size-4" />
              Cancel
            </Button>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div
      data-ocid={`profile.comment.item.${index}`}
      className="group flex items-start gap-4 rounded-xl border bg-card p-4 transition-smooth hover:border-primary/40 hover:shadow-sm"
    >
      <div className="flex flex-col items-center gap-1 rounded-lg bg-muted px-2 py-1.5 text-muted-foreground">
        <ArrowUp className="size-4 text-primary" />
        <span className="text-sm font-semibold text-foreground">
          {formatKlout(comment.score)}
        </span>
      </div>
      <div className="min-w-0 flex-1">
        <Link
          to="/post/$id"
          params={{ id: String(comment.postId) }}
          className="block"
        >
          <p className="line-clamp-3 text-foreground">{comment.body}</p>
        </Link>
        <div className="mt-1 flex items-center gap-3 text-sm text-muted-foreground">
          <span className="inline-flex items-center gap-1">
            <MessageSquare className="size-3.5" />
            On a post
          </span>
          <span>{formatDate(comment.createdAt)}</span>
        </div>
        {isAuthor && (
          <div className="mt-3 flex flex-wrap gap-2">
            <Button
              type="button"
              variant="outline"
              size="sm"
              data-ocid={`profile.comment.edit_button.${index}`}
              onClick={startEditing}
              className="rounded-full"
            >
              <Pencil className="size-3.5" />
              Edit
            </Button>
            <Button
              type="button"
              variant="outline"
              size="sm"
              data-ocid={`profile.comment.delete_button.${index}`}
              onClick={handleDelete}
              disabled={deleteComment.isPending}
              className="rounded-full text-destructive hover:bg-destructive/10 hover:text-destructive"
            >
              {deleteComment.isPending ? (
                <Loader2 className="size-3.5 animate-spin" />
              ) : (
                <Trash2 className="size-3.5" />
              )}
              Delete
            </Button>
          </div>
        )}
        {deleteError && (
          <p
            data-ocid={`profile.comment.delete_error_state.${index}`}
            className="mt-3 flex items-start gap-2 rounded-lg border border-destructive/30 bg-destructive/10 px-3 py-2 text-sm text-destructive"
          >
            <AlertCircle className="mt-0.5 size-4 shrink-0" />
            <span className="min-w-0-safe break-safe">{deleteError}</span>
          </p>
        )}
      </div>
    </div>
  );
}

function ListSkeleton() {
  return (
    <div className="space-y-3" data-ocid="profile.list_loading_state">
      {[0, 1, 2].map((i) => (
        <div
          key={i}
          className="flex items-start gap-4 rounded-xl border bg-card p-4"
        >
          <Skeleton className="h-12 w-10 rounded-lg" />
          <div className="flex-1 space-y-2">
            <Skeleton className="h-5 w-2/3" />
            <Skeleton className="h-4 w-1/3" />
          </div>
        </div>
      ))}
    </div>
  );
}

/**
 * First-time profile creation card. Shown to a signed-in caller who has no
 * profile yet (e.g. right after a data reset) so they can create one instead of
 * hitting a dead end. Submits through the existing `useSaveCallerProfile` hook.
 */
function ProfileCreateCard({
  nameDraft,
  onNameChange,
  onSubmit,
  error,
  isPending,
}: {
  nameDraft: string;
  onNameChange: (value: string) => void;
  onSubmit: (e: React.FormEvent) => void;
  error: string | null;
  isPending: boolean;
}) {
  return (
    <Card
      className="card-shadow animate-fade-in"
      data-ocid="profile.create_form"
    >
      <CardHeader className="pb-4">
        <CardTitle className="font-display text-xl">
          Create your profile
        </CardTitle>
        <CardDescription>
          Choose a display name to finish setting up your In Stitches profile.
        </CardDescription>
      </CardHeader>
      <CardContent>
        <form onSubmit={onSubmit} className="space-y-4">
          <div className="space-y-2">
            <Label htmlFor="profile-create-name">Username</Label>
            <Input
              id="profile-create-name"
              data-ocid="profile.username_input"
              value={nameDraft}
              onChange={(e) => onNameChange(e.target.value)}
              placeholder="Your display name"
              maxLength={40}
              autoComplete="username"
              aria-invalid={error ? true : undefined}
            />
          </div>
          {error && (
            <p
              data-ocid="profile.create_error_state"
              className="rounded-lg border border-destructive/30 bg-destructive/10 px-3 py-2 text-sm text-destructive"
            >
              {error}
            </p>
          )}
          <div className="flex justify-end">
            <Button
              type="submit"
              data-ocid="profile.create_button"
              disabled={isPending}
              className="rounded-full bg-primary text-primary-foreground"
            >
              {isPending ? (
                <>
                  <Loader2 className="size-4 animate-spin" />
                  Creating…
                </>
              ) : (
                "Create profile"
              )}
            </Button>
          </div>
        </form>
      </CardContent>
    </Card>
  );
}

export default function UserProfilePage() {
  const { username: routeUsername } = useParams({ strict: false });
  const router = useRouter();
  const { identity, isAuthenticated } = useAuth();
  const { actor, isFetching } = useActor(createActor);
  const { data: callerProfile } = useGetCallerUserProfile();
  const saveProfile = useSaveCallerProfile();

  const [sort, setSort] = useState<ProfileSort>(() => readSortFromUrl());
  const [activeTab, setActiveTab] = useState<ProfileTab>(() =>
    readTabFromUrl(),
  );
  const [editMode, setEditMode] = useState(false);
  const [nameDraft, setNameDraft] = useState("");
  const [descriptionDraft, setDescriptionDraft] = useState("");
  const [nameError, setNameError] = useState<string | null>(null);
  const [avatarError, setAvatarError] = useState<string | null>(null);
  const [avatarPreview, setAvatarPreview] = useState<string | null>(null);
  const [avatarProgress, setAvatarProgress] = useState<number | null>(null);
  // Holds the most recently saved avatar so a name-only save right after an
  // avatar upload preserves the new avatar instead of the stale query value.
  const [latestAvatar, setLatestAvatar] = useState<ExternalBlob | null>(null);
  const [successMessage, setSuccessMessage] = useState<string | null>(null);
  // Draft for the first-time profile creation form, shown when the signed-in
  // caller has no profile yet (e.g. right after a data reset).
  const [createNameDraft, setCreateNameDraft] = useState("");
  const [createError, setCreateError] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  // The route param is the single source of truth for the profile username.
  // Renames navigate to the new /user/:username route so the URL and route
  // param stay in sync, keeping refresh and back/forward correct.
  const username = routeUsername;

  const {
    data: user,
    isLoading: userLoading,
    isError: userError,
    refetch: refetchUser,
  } = useQuery({
    queryKey: ["userByUsername", username],
    queryFn: async () => {
      if (!actor) return null;
      return actor.getUserByUsername(username);
    },
    enabled: !!actor && !isFetching && username.length > 0,
  });

  const isOwnerProfile = callerProfile?.username === username;

  // The signed-in caller has no profile yet (e.g. right after a data reset).
  // In that case the profile creation form is the primary path, shown on the
  // caller's own profile page even when the route username does not resolve.
  const needsProfile = isAuthenticated && callerProfile === null;

  // Create the caller's profile for the first time. On success the caller
  // profile query is invalidated by the hook, so the profile header renders
  // immediately; we also navigate to the created username's route so the URL
  // matches the new profile.
  const handleCreateProfile = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = createNameDraft.trim();
    setCreateError(null);
    if (!trimmed) {
      setCreateError("Username can't be empty.");
      return;
    }
    saveProfile.mutate(
      { username: trimmed, avatar: undefined },
      {
        onSuccess: () => {
          router.navigate({
            to: "/user/$username",
            params: { username: trimmed },
            search: { sort, draftSort: "newest", tab: activeTab },
          });
        },
        onError: (err) => {
          setCreateError(
            err instanceof Error
              ? err.message
              : "Something went wrong creating your profile.",
          );
        },
      },
    );
  };

  const {
    data: posts,
    isLoading: postsLoading,
    isError: postsError,
    refetch: refetchPosts,
  } = useQuery({
    queryKey: ["postsByAuthor", user?.id.toString()],
    queryFn: async () => {
      if (!actor || !user) return [] as Post[];
      return actor.getPostsByAuthor(user.id);
    },
    enabled: !!actor && !isFetching && !!user,
  });

  // The author's own drafts. `getPostsByAuthor` returns only published posts,
  // so the caller-scoped `getMyDrafts` read supplies the drafts that belong in
  // the owner's Posts list. It is only mounted for the owner's own profile.
  const {
    data: myDrafts,
    isLoading: draftsLoading,
    isError: draftsError,
    refetch: refetchDrafts,
  } = useGetMyDrafts(isOwnerProfile);

  const {
    data: comments,
    isLoading: commentsLoading,
    isError: commentsError,
    refetch: refetchComments,
  } = useQuery({
    queryKey: ["commentsByAuthor", user?.id.toString()],
    queryFn: async () => {
      if (!actor || !user) return [] as Comment[];
      return actor.getCommentsByAuthor(user.id);
    },
    enabled: !!actor && !isFetching && !!user,
  });

  // The author's pinned post id, or null when nothing is pinned. Public read,
  // so it is fetched for every profile; the pinned post is lifted to the top of
  // the list below.
  const { data: pinnedPostId } = useGetPinnedPost(
    user?.id ?? Principal.anonymous(),
  );

  // Drafts are private to their author. The author's own posts list includes
  // their drafts (edited through the same unified post row); every other
  // viewer sees only published posts.
  const visiblePosts = useMemo(() => {
    if (!posts) return [] as Post[];
    if (!isOwnerProfile) {
      return posts.filter((post) => post.status !== PostStatus.draft);
    }
    // The owner's list merges their published posts with their own drafts,
    // de-duplicated by id in case a draft also appears in the author read.
    const byId = new Map<string, Post>();
    for (const post of posts) byId.set(post.id.toString(), post);
    for (const draft of myDrafts ?? []) {
      byId.set(draft.id.toString(), draft);
    }
    return [...byId.values()];
  }, [posts, myDrafts, isOwnerProfile]);

  // The backend returns posts/comments in unsorted map-iteration order, so the
  // active tab's list is reordered by creation date here. The author's pinned
  // post is then lifted above the normal ordering; unpinning (pinnedPostId
  // null) restores the plain date ordering.
  const sortedPosts = useMemo(() => {
    const sorted = [...visiblePosts].sort((a, b) =>
      Number(a.createdAt - b.createdAt),
    );
    const ordered = sort === "oldest" ? sorted : sorted.reverse();
    if (pinnedPostId === null || pinnedPostId === undefined) return ordered;
    const pinnedKey = pinnedPostId.toString();
    const pinned = ordered.find((post) => post.id.toString() === pinnedKey);
    if (!pinned) return ordered;
    return [
      pinned,
      ...ordered.filter((post) => post.id.toString() !== pinnedKey),
    ];
  }, [visiblePosts, sort, pinnedPostId]);

  const sortedComments = useMemo(() => {
    if (!comments) return [] as Comment[];
    const sorted = [...comments].sort((a, b) =>
      Number(a.createdAt - b.createdAt),
    );
    return sort === "oldest" ? sorted : sorted.reverse();
  }, [comments, sort]);

  if (userLoading) {
    return (
      <div data-ocid="user_profile_page" className="container py-8">
        <div className="mx-auto max-w-3xl space-y-6">
          <Card className="card-shadow overflow-hidden">
            <div className="gradient-gold h-24 w-full" />
            <CardContent className="px-6 pb-6">
              <div className="profile-stack -mt-12 flex gap-4">
                <Skeleton className="size-28 shrink-0 rounded-full border-4 border-card sm:size-32" />
                <div className="min-w-0-safe flex-1 space-y-2 pb-1">
                  <Skeleton className="mx-auto h-7 w-40 sm:mx-0" />
                  <Skeleton className="mx-auto h-4 w-56 sm:mx-0" />
                </div>
              </div>
            </CardContent>
          </Card>
          <ListSkeleton />
        </div>
      </div>
    );
  }

  if (userError) {
    return (
      <div data-ocid="user_profile_page" className="container py-8">
        <div className="mx-auto max-w-3xl">
          <ErrorState
            title="Couldn't load this profile"
            description="We hit a snag loading this profile. Please try again."
            onRetry={() => void refetchUser()}
            dataOcid="profile.error_state"
          />
        </div>
      </div>
    );
  }

  if (!user) {
    // A signed-in caller with no profile yet lands here (their default-username
    // route does not resolve). Show the profile creation form instead of a dead
    // end so they can create their profile.
    if (needsProfile) {
      return (
        <div data-ocid="user_profile_page" className="container py-8">
          <div className="mx-auto max-w-3xl space-y-6">
            <ProfileCreateCard
              nameDraft={createNameDraft}
              onNameChange={(value) => {
                setCreateNameDraft(value);
                if (createError) setCreateError(null);
              }}
              onSubmit={handleCreateProfile}
              error={createError}
              isPending={saveProfile.isPending}
            />
          </div>
        </div>
      );
    }
    return (
      <div data-ocid="user_profile_page" className="container py-8">
        <Card className="card-shadow mx-auto max-w-3xl">
          <CardContent
            data-ocid="profile.empty_state"
            className="flex flex-col items-center gap-3 px-6 py-16 text-center"
          >
            <Sparkles className="size-10 text-primary" />
            <CardTitle className="font-display text-2xl">
              User not found
            </CardTitle>
            <CardDescription>
              We couldn&apos;t find a stitcher named &ldquo;
              {formatStitcherName(username ?? "")}&rdquo;.
            </CardDescription>
            <Button
              asChild
              className="mt-2 rounded-full bg-primary text-primary-foreground"
            >
              <Link to="/">Back to the feed</Link>
            </Button>
          </CardContent>
        </Card>
      </div>
    );
  }

  const avatarUrl = user.avatar?.getDirectURL();
  const isOwner = callerProfile?.username === username;
  // The signed-in caller's Internet Identity principal, shown read-only on
  // their own profile so they can read and copy it.
  const principalId = identity?.getPrincipal().toString() ?? null;
  const mutationError =
    saveProfile.error instanceof Error ? saveProfile.error.message : null;
  const editError = avatarError ?? nameError ?? mutationError;

  const changeSort = (next: ProfileSort) => {
    setSort(next);
    const params = new URLSearchParams(window.location.search);
    params.set("sort", next);
    const queryString = params.toString();
    window.history.replaceState(
      null,
      "",
      `${window.location.pathname}${queryString ? `?${queryString}` : ""}`,
    );
  };

  // Keep the active tab in the URL so refresh and back/forward preserve the
  // selection.
  const changeTab = (next: string) => {
    const tab = parseProfileTab(next);
    setActiveTab(tab);
    const params = new URLSearchParams(window.location.search);
    params.set("tab", tab);
    const queryString = params.toString();
    window.history.replaceState(
      null,
      "",
      `${window.location.pathname}${queryString ? `?${queryString}` : ""}`,
    );
  };

  const startEditing = () => {
    setNameDraft(user.username);
    setDescriptionDraft(user.description ?? "");
    setNameError(null);
    setAvatarError(null);
    setSuccessMessage(null);
    setEditMode(true);
  };

  const cancelEditing = () => {
    setEditMode(false);
    setNameDraft("");
    setDescriptionDraft("");
    setNameError(null);
    setAvatarError(null);
    setAvatarPreview(null);
    setAvatarProgress(null);
    setSuccessMessage(null);
  };

  // Dismiss the persistent edit-panel error (avatar upload, name, or mutation).
  const dismissError = () => {
    setAvatarError(null);
    setNameError(null);
    saveProfile.reset();
  };

  const handleSaveName = () => {
    const trimmed = nameDraft.trim();
    const description = descriptionDraft;
    setNameError(null);
    setSuccessMessage(null);
    if (!trimmed) {
      setNameError("Username can't be empty.");
      return;
    }
    if (description.length > MAX_PROFILE_DESCRIPTION) {
      setNameError("Profile description must be 500 characters or fewer.");
      return;
    }
    const descriptionChanged = description !== (user.description ?? "");
    if (trimmed === user.username && !descriptionChanged) {
      setEditMode(false);
      return;
    }
    saveProfile.mutate(
      {
        username: trimmed,
        avatar: latestAvatar ?? user.avatar,
        description,
      },
      {
        onSuccess: () => {
          // Navigate to the new /user/:username route so the URL and route
          // param stay in sync (refresh and back/forward show the renamed
          // profile). The route's validateSearch requires the sort param.
          router.navigate({
            to: "/user/$username",
            params: { username: trimmed },
            search: { sort, draftSort: "newest", tab: activeTab },
          });
          setEditMode(false);
          setSuccessMessage("Profile updated.");
        },
      },
    );
  };

  const handleAvatarFile = async (file: File) => {
    const validationError = isValidAvatarFile(file);
    setAvatarError(validationError);
    setSuccessMessage(null);
    if (validationError) {
      setAvatarPreview(null);
      setAvatarProgress(null);
      return;
    }
    setAvatarPreview(URL.createObjectURL(file));
    setAvatarProgress(0);
    try {
      const blob = await fileToExternalBlob(file, (percentage) =>
        setAvatarProgress(percentage),
      );
      saveProfile.mutate(
        { username: user.username, avatar: blob },
        {
          onSuccess: () => {
            setLatestAvatar(blob);
            setAvatarPreview(null);
            setAvatarProgress(null);
            setSuccessMessage("Profile photo updated.");
          },
          onError: (err) => {
            setAvatarProgress(null);
            setAvatarError(
              err instanceof Error
                ? err.message
                : "Upload failed. Please try again.",
            );
          },
        },
      );
    } catch {
      setAvatarProgress(null);
      setAvatarError("Upload failed. Please try again.");
    }
  };

  return (
    <div data-ocid="user_profile_page" className="container py-8">
      <div className="mx-auto max-w-3xl space-y-6">
        <Card className="card-shadow overflow-hidden">
          <div className="gradient-gold h-24 w-full" />
          <CardContent className="px-6 pb-6">
            <div className="profile-stack -mt-12 flex gap-4">
              <Avatar className="avatar-ring size-28 shrink-0 rounded-full border-4 border-card shadow-sm sm:size-32">
                {avatarUrl ? (
                  <AvatarImage
                    src={avatarUrl}
                    alt={`${user.username}'s avatar`}
                  />
                ) : null}
                <AvatarFallback className="bg-accent text-3xl font-semibold text-accent-foreground">
                  {user.username.slice(0, 1).toUpperCase()}
                </AvatarFallback>
              </Avatar>
              <div className="min-w-0-safe flex-1 pb-1">
                <h1 className="break-safe font-display text-3xl font-bold text-foreground">
                  {formatStitcherName(user.username)}
                </h1>
                <div className="mt-1 flex flex-wrap items-center justify-center gap-x-4 gap-y-1 text-sm text-muted-foreground sm:justify-start">
                  <span className="inline-flex items-center gap-1.5">
                    <CalendarDays className="size-4" />
                    Joined {formatDate(user.joinDate)}
                  </span>
                  <span className="inline-flex items-center gap-1.5">
                    <Trophy className="size-4 text-primary" />
                    {formatKlout(user.klout)} Klout
                  </span>
                </div>
                {user.description.trim() ? (
                  <p
                    data-ocid="profile.description"
                    className="mt-3 whitespace-pre-line break-safe text-sm text-foreground"
                  >
                    {user.description}
                  </p>
                ) : null}
                {isOwner && principalId && (
                  <div
                    data-ocid="profile.principal_id"
                    className="mt-3 rounded-lg border bg-muted/50 px-3 py-2"
                  >
                    <span className="block text-xs font-medium uppercase tracking-wide text-muted-foreground">
                      Principal ID
                    </span>
                    <span className="mt-0.5 block select-all break-all font-mono text-xs text-foreground">
                      {principalId}
                    </span>
                  </div>
                )}
              </div>
              {isOwner && (
                <Button
                  variant="outline"
                  size="sm"
                  data-ocid="profile.edit_button"
                  onClick={startEditing}
                  className="shrink-0 rounded-full"
                >
                  <Pencil className="size-4" />
                  Edit profile
                </Button>
              )}
              {!isOwner && identity && (
                <Button
                  asChild
                  size="sm"
                  data-ocid="profile.message_button"
                  className="shrink-0 rounded-full bg-primary text-primary-foreground"
                >
                  <Link to="/messages" search={{ to: user.username }}>
                    <MessageSquare className="size-4" />
                    Message
                  </Link>
                </Button>
              )}
            </div>
          </CardContent>
        </Card>

        {needsProfile && (
          <ProfileCreateCard
            nameDraft={createNameDraft}
            onNameChange={(value) => {
              setCreateNameDraft(value);
              if (createError) setCreateError(null);
            }}
            onSubmit={handleCreateProfile}
            error={createError}
            isPending={saveProfile.isPending}
          />
        )}

        {isOwner && editMode && (
          <Card
            className="card-shadow animate-fade-in"
            data-ocid="profile.edit_panel"
          >
            <CardHeader className="pb-4">
              <CardTitle className="font-display text-xl">
                Edit profile
              </CardTitle>
              <CardDescription>
                Update your display name and profile photo.
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-6">
              <div className="space-y-2">
                <Label htmlFor="profile-name">Display name</Label>
                <Input
                  id="profile-name"
                  data-ocid="profile.name_input"
                  value={nameDraft}
                  onChange={(e) => {
                    setNameDraft(e.target.value);
                    if (nameError) setNameError(null);
                  }}
                  maxLength={40}
                  className="sm:max-w-xs"
                  aria-invalid={nameError ? true : undefined}
                />
              </div>

              <div className="space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <Label htmlFor="profile-description">
                    Profile Description
                  </Label>
                  <span
                    data-ocid="profile.description_counter"
                    className="text-xs tabular-nums text-muted-foreground"
                  >
                    {descriptionDraft.length}/{MAX_PROFILE_DESCRIPTION}
                  </span>
                </div>
                <Textarea
                  id="profile-description"
                  data-ocid="profile.description_input"
                  value={descriptionDraft}
                  onChange={(e) => {
                    setDescriptionDraft(e.target.value);
                    if (nameError) setNameError(null);
                  }}
                  maxLength={MAX_PROFILE_DESCRIPTION}
                  rows={4}
                  placeholder="Tell the community a little about yourself."
                  aria-invalid={nameError ? true : undefined}
                />
                <p className="text-xs text-muted-foreground">
                  Up to {MAX_PROFILE_DESCRIPTION} characters. Line breaks are
                  preserved.
                </p>
              </div>

              <div className="space-y-2">
                <span className="text-sm font-medium text-foreground">
                  Profile photo
                </span>
                <button
                  type="button"
                  data-ocid="profile.avatar_upload_button"
                  onClick={() => fileInputRef.current?.click()}
                  disabled={saveProfile.isPending}
                  className="stitch-border group flex w-full items-center gap-4 rounded-2xl bg-background p-4 text-left transition-colors hover:border-accent/70 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:cursor-not-allowed disabled:opacity-60"
                >
                  <Avatar className="avatar-ring size-16 shrink-0 rounded-full border-2 border-card">
                    {avatarPreview ? (
                      <AvatarImage
                        src={avatarPreview}
                        alt="New profile photo preview"
                      />
                    ) : avatarUrl ? (
                      <AvatarImage
                        src={avatarUrl}
                        alt={`${user.username}'s avatar`}
                      />
                    ) : null}
                    <AvatarFallback className="bg-accent text-xl font-semibold text-accent-foreground">
                      {user.username.slice(0, 1).toUpperCase()}
                    </AvatarFallback>
                  </Avatar>
                  <span className="min-w-0 flex-1">
                    <span className="block text-sm font-semibold text-foreground">
                      Change profile photo
                    </span>
                    <span className="block text-xs text-muted-foreground">
                      PNG, JPG, GIF, or WebP up to 2 MB.
                    </span>
                  </span>
                  <Camera className="size-5 shrink-0 text-accent" />
                </button>
                {avatarProgress !== null && (
                  <div
                    data-ocid="profile.avatar_progress"
                    role="progressbar"
                    tabIndex={-1}
                    aria-valuemin={0}
                    aria-valuemax={100}
                    aria-valuenow={Math.round(avatarProgress)}
                    className="h-1.5 w-full overflow-hidden rounded-full bg-muted"
                  >
                    <div
                      className="progress-shimmer h-full rounded-full"
                      style={{ width: `${Math.max(4, avatarProgress)}%` }}
                    />
                  </div>
                )}
              </div>

              <div className="flex flex-wrap gap-2">
                <Button
                  type="button"
                  data-ocid="profile.save_button"
                  onClick={handleSaveName}
                  disabled={saveProfile.isPending}
                  className="rounded-full bg-primary text-primary-foreground"
                >
                  {saveProfile.isPending ? (
                    <>
                      <Loader2 className="size-4 animate-spin" />
                      Saving…
                    </>
                  ) : (
                    "Save"
                  )}
                </Button>
                <Button
                  type="button"
                  variant="ghost"
                  data-ocid="profile.cancel_button"
                  onClick={cancelEditing}
                  disabled={saveProfile.isPending}
                >
                  Cancel
                </Button>
              </div>

              {editError && (
                <div
                  data-ocid="profile.edit_error_state"
                  className="flex items-start justify-between gap-3 rounded-lg border border-destructive/30 bg-destructive/10 px-3 py-2 text-sm text-destructive"
                >
                  <span className="min-w-0-safe flex-1 break-safe">
                    {editError}
                  </span>
                  <button
                    type="button"
                    data-ocid="profile.edit_error_dismiss_button"
                    onClick={dismissError}
                    aria-label="Dismiss error"
                    className="shrink-0 rounded-full p-1 text-destructive transition-colors hover:bg-destructive/15 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                  >
                    <X className="size-4" />
                  </button>
                </div>
              )}
              {successMessage && (
                <p
                  data-ocid="profile.edit_success_state"
                  className="rounded-lg border border-[oklch(var(--success)/0.3)] bg-[oklch(var(--success)/0.1)] px-3 py-2 text-sm text-[oklch(var(--success))]"
                >
                  {successMessage}
                </p>
              )}
            </CardContent>
          </Card>
        )}

        <input
          ref={fileInputRef}
          type="file"
          accept="image/*"
          data-ocid="profile.avatar_input"
          className="hidden"
          onChange={(e) => {
            const file = e.target.files?.[0];
            if (file) void handleAvatarFile(file);
            e.target.value = "";
          }}
        />

        <Tabs
          value={activeTab === "comments" ? "comments" : "posts"}
          data-ocid="profile.tabs"
          onValueChange={changeTab}
        >
          <div className="flex flex-wrap items-center justify-between gap-3">
            <TabsList className="rounded-full bg-muted">
              <TabsTrigger
                value="posts"
                data-ocid="profile.tab.posts"
                className="rounded-full"
              >
                Posts
              </TabsTrigger>
              <TabsTrigger
                value="comments"
                data-ocid="profile.tab.comments"
                className="rounded-full"
              >
                Comments
              </TabsTrigger>
            </TabsList>
            <fieldset
              aria-label="Sort posts and comments by date"
              data-ocid="profile.sort_toggle"
              className="m-0 flex min-w-0 items-center rounded-full border bg-muted p-1"
            >
              <button
                type="button"
                data-ocid="profile.sort.newest"
                aria-pressed={sort === "newest"}
                onClick={() => changeSort("newest")}
                className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-sm font-medium transition-colors ${
                  sort === "newest"
                    ? "bg-card text-foreground shadow-inset-soft"
                    : "text-muted-foreground hover:text-foreground"
                }`}
              >
                <ArrowUpWideNarrow className="size-4" />
                Newest first
              </button>
              <button
                type="button"
                data-ocid="profile.sort.oldest"
                aria-pressed={sort === "oldest"}
                onClick={() => changeSort("oldest")}
                className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-sm font-medium transition-colors ${
                  sort === "oldest"
                    ? "bg-card text-foreground shadow-inset-soft"
                    : "text-muted-foreground hover:text-foreground"
                }`}
              >
                <ArrowDownWideNarrow className="size-4" />
                Oldest first
              </button>
            </fieldset>
          </div>

          <TabsContent value="posts" className="mt-4">
            {postsLoading || (isOwnerProfile && draftsLoading) ? (
              <ListSkeleton />
            ) : postsError || (isOwnerProfile && draftsError) ? (
              <ErrorState
                title="Couldn't load posts"
                description="We hit a snag loading this user's posts. Please try again."
                onRetry={() => {
                  void refetchPosts();
                  if (isOwnerProfile) void refetchDrafts();
                }}
                dataOcid="profile.posts_error_state"
              />
            ) : sortedPosts.length > 0 ? (
              <div className="space-y-3" data-ocid="profile.posts_list">
                {sortedPosts.map((post, i) => (
                  <PostRow
                    key={post.id.toString()}
                    post={post}
                    index={i}
                    isPinned={
                      pinnedPostId !== null &&
                      pinnedPostId !== undefined &&
                      post.id.toString() === pinnedPostId.toString()
                    }
                  />
                ))}
              </div>
            ) : (
              <Card className="card-shadow">
                <CardContent
                  data-ocid="profile.posts_empty_state"
                  className="flex flex-col items-center gap-2 px-6 py-12 text-center"
                >
                  <MessageSquare className="size-8 text-muted-foreground" />
                  <CardTitle className="font-display text-xl">
                    No posts yet
                  </CardTitle>
                  <CardDescription>
                    {isOwner
                      ? "You haven't shared any stitches yet. Start a post or save a draft."
                      : `${formatStitcherName(user.username)} hasn't shared any stitches yet.`}
                  </CardDescription>
                  {isOwner && (
                    <Button
                      asChild
                      className="mt-2 rounded-full bg-primary text-primary-foreground"
                    >
                      <Link to="/create-post">Write a post</Link>
                    </Button>
                  )}
                </CardContent>
              </Card>
            )}
          </TabsContent>

          <TabsContent value="comments" className="mt-4">
            {commentsLoading ? (
              <ListSkeleton />
            ) : commentsError ? (
              <ErrorState
                title="Couldn't load comments"
                description="We hit a snag loading this user's comments. Please try again."
                onRetry={() => void refetchComments()}
                dataOcid="profile.comments_error_state"
              />
            ) : sortedComments.length > 0 ? (
              <div className="space-y-3" data-ocid="profile.comments_list">
                {sortedComments.map((comment, i) => (
                  <CommentRow
                    key={comment.id.toString()}
                    comment={comment}
                    index={i}
                  />
                ))}
              </div>
            ) : (
              <Card className="card-shadow">
                <CardContent
                  data-ocid="profile.comments_empty_state"
                  className="flex flex-col items-center gap-2 px-6 py-12 text-center"
                >
                  <MessageSquare className="size-8 text-muted-foreground" />
                  <CardTitle className="font-display text-xl">
                    No comments yet
                  </CardTitle>
                  <CardDescription>
                    {formatStitcherName(user.username)} hasn&apos;t joined any
                    conversations yet.
                  </CardDescription>
                </CardContent>
              </Card>
            )}
          </TabsContent>
        </Tabs>
      </div>
    </div>
  );
}
