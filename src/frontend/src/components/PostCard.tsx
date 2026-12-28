import CategoryBreadcrumb from "@/components/CategoryBreadcrumb";
import ImageReorderList from "@/components/ImageReorderList";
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
import {
  useDeleteOwnPost,
  useGetUserProfile,
  useListCategories,
  useListTags,
  useUpdatePost,
} from "@/lib/api";
import { PostStatus } from "@/lib/backend";
import type { Post } from "@/lib/backend";
import {
  groupCategories,
  resolvePostTagNames,
  tagsByCategoryMap,
} from "@/lib/categories";
import { formatStitcherName } from "@/lib/format";
import {
  MAX_POST_IMAGES,
  type StagedImage,
  createStagedImageId,
  fileToExternalBlob,
  isValidPostImageFile,
  toPostImages,
} from "@/lib/upload";
import { Link } from "@tanstack/react-router";
import {
  AlertCircle,
  Check,
  ImagePlus,
  Loader2,
  MessageCircle,
  Pencil,
  Trash2,
} from "lucide-react";
import { useMemo, useRef, useState } from "react";

interface PostCardProps {
  post: Post;
  /**
   * The post's tag names, resolved by the caller when it already has the
   * category's tags. When omitted the card resolves them itself from the
   * post's category, so tags still render beside the breadcrumb.
   */
  tagNames?: string[];
}

function formatRelativeTime(createdAt: bigint): string {
  const seconds = Math.floor(
    (Date.now() - Number(createdAt) / 1_000_000) / 1000,
  );
  if (seconds < 60) return "just now";
  const minutes = Math.floor(seconds / 60);
  if (minutes < 60) return `${minutes}m ago`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours}h ago`;
  const days = Math.floor(hours / 24);
  if (days < 7) return `${days}d ago`;
  const weeks = Math.floor(days / 7);
  if (weeks < 5) return `${weeks}w ago`;
  const months = Math.floor(days / 30);
  if (months < 12) return `${months}mo ago`;
  return `${Math.floor(days / 365)}y ago`;
}

export default function PostCard({ post, tagNames }: PostCardProps) {
  const thumbnail = post.images[0]?.blob.directURL;
  const { data: author } = useGetUserProfile(post.author);
  const { identity } = useAuth();
  const { data: categories, isLoading: categoriesLoading } =
    useListCategories();
  const { data: categoryTags } = useListTags(post.category);
  const updatePost = useUpdatePost();
  const deleteOwnPost = useDeleteOwnPost();

  // Tags shown beside the breadcrumb: the caller's resolved names when given,
  // otherwise resolved from this post's category tags.
  const displayTagNames = useMemo(
    () => tagNames ?? resolvePostTagNames(post, categoryTags ?? []),
    [tagNames, post, categoryTags],
  );

  const authorName = author?.username ?? post.author.toString().slice(0, 8);
  const displayName = formatStitcherName(authorName);
  const isAuthor =
    !!identity && identity.getPrincipal().toString() === post.author.toString();

  const [isEditing, setIsEditing] = useState(false);
  const [title, setTitle] = useState("");
  const [body, setBody] = useState("");
  const [link, setLink] = useState("");
  const [category, setCategory] = useState("");
  const [tagIds, setTagIds] = useState<bigint[]>([]);
  const [status, setStatus] = useState<PostStatus>(PostStatus.published);
  const [images, setImages] = useState<StagedImage[]>([]);
  const [uploadProgress, setUploadProgress] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [deleteError, setDeleteError] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const remainingSlots = MAX_POST_IMAGES - images.length;

  // Each top-level category heads one group with its tags alphabetized beneath
  // it, so the open dropdown shows the hierarchy instead of detached entries.
  // The post's own category tags are merged in so the picker always has the
  // selected category's tags even before the all-tags read resolves.
  const categoryGroups = useMemo(() => {
    const map = tagsByCategoryMap(
      post.category && (categoryTags ?? []).length > 0
        ? [[post.category, categoryTags ?? []]]
        : [],
    );
    return groupCategories(categories ?? [], map);
  }, [categories, categoryTags, post.category]);
  const selectedGroup = categoryGroups.find(
    (group) => group.parent.name === category,
  );
  const selectedTags = selectedGroup?.tags ?? [];

  // Changing the category drops any selected tag that does not belong to the
  // new category, so a post never carries another category's tag.
  const handleCategoryChange = (next: string) => {
    setCategory(next);
    const allowed = new Set(
      categoryGroups
        .find((group) => group.parent.name === next)
        ?.tags.map((tag) => tag.id.toString()) ?? [],
    );
    setTagIds((prev) => prev.filter((id) => allowed.has(id.toString())));
  };

  const toggleTag = (id: bigint) => {
    setTagIds((prev) =>
      prev.some((existing) => existing === id)
        ? prev.filter((existing) => existing !== id)
        : [...prev, id],
    );
  };

  const openEdit = () => {
    setTitle(post.title);
    setBody(post.body);
    setLink(post.link ?? "");
    setCategory(post.category);
    setTagIds(post.tagIds ?? []);
    setStatus(post.status);
    setImages(
      post.images.slice(0, MAX_POST_IMAGES).map((image) => ({
        id: createStagedImageId(image.blob.directURL),
        blob: image.blob,
        caption: image.caption,
      })),
    );
    setError(null);
    setIsEditing(true);
  };

  const closeEdit = () => {
    setImages((prev) => {
      for (const image of prev) {
        if (image.preview) URL.revokeObjectURL(image.preview);
      }
      return [];
    });
    setIsEditing(false);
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

  const handleSave = (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    // Publishing requires the required fields; saving as a draft does not, so a
    // draft may be kept with an empty title, body, or category.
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

    const captured = {
      title: title.trim(),
      body: body.trim(),
      link: link.trim() ? link.trim() : undefined,
      category,
      tagIds,
      status,
      images: toPostImages(images),
    };
    updatePost.mutate(
      { id: post.id, input: captured },
      {
        onSuccess: () => {
          closeEdit();
        },
        onError: (err) => {
          setError(
            err instanceof Error
              ? err.message
              : "Something went wrong updating your post.",
          );
        },
      },
    );
  };

  return (
    <article
      data-ocid="post_card"
      className="flex overflow-hidden rounded-2xl border bg-card card-shadow transition-shadow hover:card-shadow-hover"
    >
      <VoteRail postId={post.id} score={post.score} />

      <div className="flex min-w-0 flex-1 flex-col gap-4 p-4">
        {isEditing ? (
          <form
            onSubmit={handleSave}
            data-ocid="post_card.edit_form"
            className="space-y-4"
          >
            <div className="space-y-2">
              <Label htmlFor={`post-edit-title-${post.id}`}>Title</Label>
              <Input
                id={`post-edit-title-${post.id}`}
                data-ocid="post_card.edit_title_input"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="Give your post a clear title"
                maxLength={200}
              />
            </div>

            <div className="space-y-2">
              <Label htmlFor={`post-edit-body-${post.id}`}>Body</Label>
              <Textarea
                id={`post-edit-body-${post.id}`}
                data-ocid="post_card.edit_body_input"
                value={body}
                onChange={(e) => setBody(e.target.value)}
                placeholder="Tell the community about your project, pattern, or idea…"
                rows={4}
              />
            </div>

            <div className="space-y-2">
              <Label htmlFor={`post-edit-link-${post.id}`}>
                Link (optional)
              </Label>
              <Input
                id={`post-edit-link-${post.id}`}
                data-ocid="post_card.edit_link_input"
                value={link}
                onChange={(e) => setLink(e.target.value)}
                placeholder="https://…"
                type="url"
              />
            </div>

            <div className="space-y-2">
              <Label htmlFor={`post-edit-category-${post.id}`}>Category</Label>
              <Select value={category} onValueChange={handleCategoryChange}>
                <SelectTrigger
                  id={`post-edit-category-${post.id}`}
                  data-ocid="post_card.edit_category_select"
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
                          value={group.parent.name}
                          className="text-base font-semibold text-foreground"
                        >
                          {group.parent.name}
                        </SelectItem>
                        {group.tags.map((tag) => (
                          <SelectItem
                            key={`${group.parent.name}::${tag.id.toString()}`}
                            value={`${group.parent.name}::${tag.id.toString()}`}
                            disabled
                            className="pl-6 text-sm text-muted-foreground"
                          >
                            {tag.name}
                          </SelectItem>
                        ))}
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

            {category && (
              <div className="space-y-2">
                <Label>Tags (optional)</Label>
                {selectedTags.length > 0 ? (
                  <div
                    data-ocid="post_card.edit_tag_toggles"
                    className="flex flex-wrap gap-2"
                  >
                    {selectedTags.map((tag) => {
                      const active = tagIds.some((id) => id === tag.id);
                      return (
                        <button
                          key={tag.id.toString()}
                          type="button"
                          aria-pressed={active}
                          data-ocid={`post_card.edit_tag_toggle.${tag.id.toString()}`}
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
                ) : (
                  <p
                    data-ocid="post_card.edit_tags_empty_state"
                    className="text-sm text-muted-foreground"
                  >
                    This category has no tags yet.
                  </p>
                )}
              </div>
            )}

            <div className="space-y-2">
              <Label htmlFor={`post-edit-status-${post.id}`}>Status</Label>
              <Select
                value={status}
                onValueChange={(value) => setStatus(value as PostStatus)}
              >
                <SelectTrigger
                  id={`post-edit-status-${post.id}`}
                  data-ocid="post_card.edit_status_select"
                  className="w-full"
                >
                  <SelectValue placeholder="Choose a status" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value={PostStatus.published}>
                    Published
                  </SelectItem>
                  <SelectItem value={PostStatus.draft}>Draft</SelectItem>
                </SelectContent>
              </Select>
              <p className="text-sm text-muted-foreground">
                Drafts stay private to you and never appear in the feed.
              </p>
            </div>

            <div className="space-y-2">
              <Label>
                Images ({images.length}/{MAX_POST_IMAGES})
              </Label>
              <ImageReorderList
                images={images}
                onChange={setImages}
                onRemove={removeImage}
                ocidPrefix="post_card.edit"
                label="Post images"
                disabled={updatePost.isPending}
              />
              {remainingSlots > 0 && (
                <label
                  data-ocid="post_card.edit_upload_button"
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
                    onChange={(e) => handleFiles(e.target.files)}
                  />
                </label>
              )}
              {uploadProgress !== null && (
                <div
                  data-ocid="post_card.edit_upload_progress"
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
                data-ocid="post_card.edit_error_state"
                className="rounded-lg border border-destructive/30 bg-destructive/10 px-3 py-2 text-sm text-destructive"
              >
                {error}
              </p>
            )}

            <div className="flex items-center justify-end gap-3 pt-1">
              <Button
                type="button"
                variant="ghost"
                size="sm"
                data-ocid="post_card.edit_cancel_button"
                onClick={closeEdit}
              >
                Cancel
              </Button>
              <Button
                type="submit"
                size="sm"
                data-ocid="post_card.edit_save_button"
                className="rounded-full bg-primary text-primary-foreground"
                disabled={updatePost.isPending}
              >
                {updatePost.isPending ? (
                  <>
                    <Loader2 className="size-4 animate-spin" />
                    Saving…
                  </>
                ) : (
                  "Save"
                )}
              </Button>
            </div>
          </form>
        ) : (
          <div className="flex min-w-0 flex-1 gap-4">
            {thumbnail ? (
              <Link
                to="/post/$id"
                params={{ id: String(post.id) }}
                className="shrink-0"
                data-ocid="post_card.thumbnail"
              >
                <img
                  src={thumbnail}
                  alt=""
                  className="h-20 w-20 rounded-xl object-cover"
                />
              </Link>
            ) : null}

            <div className="min-w-0 flex-1">
              <div className="mb-1 flex items-center gap-2">
                <CategoryBreadcrumb
                  category={post.category}
                  tags={displayTagNames}
                  data-ocid="post_card.category"
                />
              </div>

              <h3 className="font-display text-lg font-semibold leading-snug text-foreground">
                <Link
                  to="/post/$id"
                  params={{ id: String(post.id) }}
                  data-ocid="post_card.title"
                  className="hover:text-primary"
                >
                  {post.title}
                </Link>
              </h3>

              <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-sm text-muted-foreground">
                <Link
                  to="/user/$username"
                  params={{ username: authorName }}
                  search={{}}
                  data-ocid="post_card.author"
                  className="text-primary hover:underline"
                >
                  u/{displayName}
                </Link>
                <span aria-hidden="true">·</span>
                <span data-ocid="post_card.time">
                  {formatRelativeTime(post.createdAt)}
                </span>
                <span aria-hidden="true">·</span>
                <span
                  data-ocid="post_card.comments"
                  className="inline-flex items-center gap-1"
                >
                  <MessageCircle className="size-3.5" />
                  {Number(post.commentCount)} comments
                </span>
              </div>

              {isAuthor && (
                <div className="mt-3 flex items-center gap-2">
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    data-ocid="post_card.edit_button"
                    onClick={openEdit}
                    className="gap-1.5 text-muted-foreground hover:text-foreground"
                  >
                    <Pencil className="size-3.5" />
                    Edit
                  </Button>

                  <AlertDialog>
                    <AlertDialogTrigger asChild>
                      <Button
                        type="button"
                        variant="ghost"
                        size="sm"
                        data-ocid="post_card.delete_button"
                        className="gap-1.5 text-muted-foreground hover:text-destructive"
                      >
                        <Trash2 className="size-3.5" />
                        Delete
                      </Button>
                    </AlertDialogTrigger>
                    <AlertDialogContent>
                      <AlertDialogHeader>
                        <AlertDialogTitle>Delete this post?</AlertDialogTitle>
                        <AlertDialogDescription>
                          This will permanently remove “{post.title}” from the
                          feed, category views, search, and its detail page,
                          along with all of its comments. This action cannot be
                          undone.
                        </AlertDialogDescription>
                      </AlertDialogHeader>
                      <AlertDialogFooter>
                        <AlertDialogCancel
                          data-ocid="post_card.delete_cancel_button"
                          disabled={deleteOwnPost.isPending}
                        >
                          Cancel
                        </AlertDialogCancel>
                        <AlertDialogAction
                          data-ocid="post_card.delete_confirm_button"
                          className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
                          disabled={deleteOwnPost.isPending}
                          onClick={(e) => {
                            e.preventDefault();
                            setDeleteError(null);
                            deleteOwnPost.mutate(post.id, {
                              onError: (err) =>
                                setDeleteError(
                                  err instanceof Error
                                    ? err.message
                                    : "Couldn't delete this post. Please try again.",
                                ),
                            });
                          }}
                        >
                          {deleteOwnPost.isPending ? (
                            <>
                              <Loader2 className="size-4 animate-spin" />
                              Deleting…
                            </>
                          ) : (
                            "Delete"
                          )}
                        </AlertDialogAction>
                      </AlertDialogFooter>
                    </AlertDialogContent>
                  </AlertDialog>
                </div>
              )}

              {deleteError && (
                <p
                  data-ocid="post_card.delete_error_state"
                  className="mt-3 flex items-start gap-2 rounded-lg border border-destructive/30 bg-destructive/10 px-3 py-2 text-sm text-destructive"
                >
                  <AlertCircle className="mt-0.5 size-4 shrink-0" />
                  <span className="min-w-0-safe break-safe">{deleteError}</span>
                </p>
              )}
            </div>
          </div>
        )}
      </div>
    </article>
  );
}
