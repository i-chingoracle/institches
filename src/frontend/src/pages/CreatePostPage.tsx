import ImageReorderList from "@/components/ImageReorderList";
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
import { useCreatePost, useListAllTags, useListCategories } from "@/lib/api";
import { PostStatus } from "@/lib/backend";
import { groupCategories, tagsByCategoryMap } from "@/lib/categories";
import {
  MAX_POST_IMAGES,
  type StagedImage,
  createStagedImageId,
  fileToExternalBlob,
  isValidPostImageFile,
  toPostImages,
} from "@/lib/upload";
import { useNavigate } from "@tanstack/react-router";
import { Check, ImagePlus, Link2, Loader2, LogIn } from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";

export default function CreatePostPage() {
  const navigate = useNavigate();
  const { isAuthenticated, isInitializing, isLoggingIn, login } = useAuth();
  const { data: categories, isLoading: categoriesLoading } =
    useListCategories();
  const { data: allTags } = useListAllTags();
  const createPost = useCreatePost();

  const [title, setTitle] = useState("");
  const [body, setBody] = useState("");
  const [link, setLink] = useState("");
  const [category, setCategory] = useState("");
  const [tagIds, setTagIds] = useState<bigint[]>([]);
  const [status, setStatus] = useState<PostStatus>(PostStatus.published);
  const [images, setImages] = useState<StagedImage[]>([]);
  const [error, setError] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  // Bound the initializing gate. If the identity provider never settles (e.g.
  // after a data reset), `isInitializing` can stay true and would hide the form
  // from a signed-in Admin forever. After a short grace period we stop blocking
  // so the form renders once authentication is known.
  const [initTimedOut, setInitTimedOut] = useState(false);
  useEffect(() => {
    if (!isInitializing) return;
    const timer = setTimeout(() => setInitTimedOut(true), 4000);
    return () => clearTimeout(timer);
  }, [isInitializing]);

  const remainingSlots = MAX_POST_IMAGES - images.length;
  const isDraft = status === PostStatus.draft;

  // Each top-level category heads one group, so the open dropdown shows the
  // hierarchy instead of detached entries. The tags map attaches each
  // category's tags so the static tag selector can offer them.
  const categoryGroups = useMemo(
    () => groupCategories(categories ?? [], tagsByCategoryMap(allTags ?? [])),
    [categories, allTags],
  );

  // The tags offered as static options: only the selected category's tags.
  // Until a category is chosen no tag options are shown at all.
  const tagGroups = useMemo(() => {
    if (!category) return [];
    const group = categoryGroups.find(
      (entry) => entry.parent.name === category,
    );
    return group && group.tags.length > 0
      ? [{ name: group.parent.name, tags: group.tags }]
      : [];
  }, [category, categoryGroups]);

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

  const handleFiles = async (files: FileList | null) => {
    if (!files) return;
    setError(null);
    const accepted: StagedImage[] = [];
    let firstError: string | null = null;
    for (const file of Array.from(files)) {
      if (images.length + accepted.length >= MAX_POST_IMAGES) break;
      const validationError = isValidPostImageFile(file);
      if (validationError) {
        firstError ??= validationError;
        continue;
      }
      accepted.push({
        id: createStagedImageId(),
        blob: await fileToExternalBlob(file),
        preview: URL.createObjectURL(file),
      });
    }
    if (accepted.length > 0) {
      setImages((prev) => [...prev, ...accepted].slice(0, MAX_POST_IMAGES));
    }
    if (firstError) setError(firstError);
    if (fileInputRef.current) fileInputRef.current.value = "";
  };

  const removeImage = (index: number) => {
    setImages((prev) => {
      const target = prev[index];
      if (target?.preview) URL.revokeObjectURL(target.preview);
      return prev.filter((_, i) => i !== index);
    });
  };

  // One create path for both choices. A draft may be saved with an empty title,
  // body, or category, so the required-field checks run only when the author
  // chose Publish. The chosen status travels on the same `createPost` input, so
  // there is no separate draft-only call.
  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    if (!isDraft) {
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

    try {
      const id = await createPost.mutateAsync({
        title: title.trim(),
        body: body.trim(),
        link: link.trim() ? link.trim() : undefined,
        category: category.trim(),
        tagIds,
        status,
        images: toPostImages(images),
      });
      navigate({ to: "/post/$id", params: { id: id.toString() } });
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : isDraft
            ? "Something went wrong saving your draft."
            : "Something went wrong creating your post.",
      );
    }
  };

  if (isInitializing && !initTimedOut) {
    return (
      <div
        data-ocid="create_post_loading"
        className="container flex justify-center py-24"
      >
        <Loader2 className="size-6 animate-spin text-muted-foreground" />
      </div>
    );
  }

  if (!isAuthenticated) {
    return (
      <div className="container py-16">
        <div
          data-ocid="create_post_login_prompt"
          className="card-shadow mx-auto max-w-md rounded-2xl border bg-card p-8 text-center"
        >
          <div className="mx-auto mb-4 flex size-14 items-center justify-center rounded-full bg-accent/15">
            <LogIn className="size-7 text-accent" />
          </div>
          <h1 className="font-display text-2xl font-bold text-foreground">
            Sign in to share your stitches
          </h1>
          <p className="mt-2 text-muted-foreground">
            You need to be signed in to create a post. Log in with Internet
            Identity to get started.
          </p>
          <Button
            data-ocid="create_post_login_button"
            className="mt-6 rounded-full bg-primary text-primary-foreground"
            onClick={() => login()}
            disabled={isLoggingIn}
          >
            {isLoggingIn ? "Signing in…" : "Sign in"}
          </Button>
        </div>
      </div>
    );
  }

  return (
    <div data-ocid="create_post_page" className="container max-w-3xl py-10">
      <div className="mb-8">
        <h1 className="font-display text-3xl font-bold text-foreground">
          Create a post
        </h1>
        <p className="mt-1 text-muted-foreground">
          Share a project, pattern, or link with the In Stitches community.
        </p>
      </div>

      <form
        onSubmit={handleSubmit}
        className="card-shadow space-y-6 rounded-2xl border bg-card p-6 sm:p-8"
      >
        <fieldset className="space-y-2">
          <legend className="text-sm font-medium text-foreground">
            Status
          </legend>
          <div
            data-ocid="create_post.status_toggle"
            className="inline-flex rounded-full border border-input bg-background p-1"
          >
            <label
              data-ocid="create_post.status_publish"
              className={`cursor-pointer rounded-full px-4 py-1.5 text-sm font-medium transition-colors ${
                status === PostStatus.published
                  ? "bg-primary text-primary-foreground"
                  : "text-muted-foreground hover:text-foreground"
              }`}
            >
              <input
                type="radio"
                name="post-status"
                value={PostStatus.published}
                checked={status === PostStatus.published}
                onChange={() => setStatus(PostStatus.published)}
                className="sr-only"
              />
              Publish
            </label>
            <label
              data-ocid="create_post.status_draft"
              className={`cursor-pointer rounded-full px-4 py-1.5 text-sm font-medium transition-colors ${
                status === PostStatus.draft
                  ? "bg-primary text-primary-foreground"
                  : "text-muted-foreground hover:text-foreground"
              }`}
            >
              <input
                type="radio"
                name="post-status"
                value={PostStatus.draft}
                checked={status === PostStatus.draft}
                onChange={() => setStatus(PostStatus.draft)}
                className="sr-only"
              />
              Draft
            </label>
          </div>
          <p className="text-sm text-muted-foreground">
            {isDraft
              ? "Drafts stay private to you and never appear in the feed."
              : "Published posts are visible to everyone in the community."}
          </p>
        </fieldset>

        <div className="space-y-2">
          <Label htmlFor="post-title">
            Title{isDraft ? " (optional)" : ""}
          </Label>
          <Input
            id="post-title"
            data-ocid="create_post.title_input"
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder="Give your post a clear title"
            maxLength={200}
          />
        </div>

        <div className="space-y-2">
          <Label htmlFor="post-body">Body{isDraft ? " (optional)" : ""}</Label>
          <Textarea
            id="post-body"
            data-ocid="create_post.body_input"
            value={body}
            onChange={(e) => setBody(e.target.value)}
            placeholder="Tell the community about your project, pattern, or idea…"
            rows={6}
          />
        </div>

        <div className="space-y-2">
          <Label htmlFor="post-link">Link (optional)</Label>
          <div className="relative">
            <Link2 className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
            <Input
              id="post-link"
              data-ocid="create_post.link_input"
              value={link}
              onChange={(e) => setLink(e.target.value)}
              placeholder="https://…"
              className="pl-9"
              type="url"
            />
          </div>
        </div>

        <div className="space-y-2">
          <Label htmlFor="post-category">
            Category{isDraft ? " (optional)" : ""}
          </Label>
          <Select value={category} onValueChange={handleCategoryChange}>
            <SelectTrigger
              id="post-category"
              data-ocid="create_post.category_select"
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
              data-ocid="create_post.tag_toggles"
              className="space-y-3 rounded-xl border border-input bg-background p-3"
            >
              {tagGroups.map((group) => (
                <div key={group.name} className="space-y-1.5">
                  <div className="flex flex-wrap gap-2">
                    {group.tags.map((tag) => {
                      const active = tagIds.some((id) => id === tag.id);
                      return (
                        <button
                          key={tag.id.toString()}
                          type="button"
                          aria-pressed={active}
                          data-ocid={`create_post.tag_toggle.${tag.id.toString()}`}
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
              data-ocid="create_post.tags_empty_state"
              className="text-sm text-muted-foreground"
            >
              {category
                ? "This category has no tags yet."
                : "No tags are available yet."}
            </p>
          )}
        </div>

        <div className="space-y-2">
          <Label>
            Images ({images.length}/{MAX_POST_IMAGES})
          </Label>
          <ImageReorderList
            images={images}
            onChange={setImages}
            onRemove={removeImage}
            ocidPrefix="create_post"
            label="Post images"
            disabled={createPost.isPending}
          />
          {remainingSlots > 0 && (
            <label
              data-ocid="create_post.upload_button"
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
          <p className="text-xs text-muted-foreground">
            Up to {MAX_POST_IMAGES} images per post.
          </p>
        </div>

        {error && (
          <p
            data-ocid="create_post.error_state"
            className="rounded-lg border border-destructive/30 bg-destructive/10 px-3 py-2 text-sm text-destructive"
          >
            {error}
          </p>
        )}

        <div className="flex flex-wrap items-center justify-end gap-3 pt-2">
          <Button
            type="button"
            variant="ghost"
            data-ocid="create_post.cancel_button"
            onClick={() => navigate({ to: "/" })}
            disabled={createPost.isPending}
          >
            Cancel
          </Button>
          <Button
            type="submit"
            data-ocid="create_post.submit_button"
            className="rounded-full bg-primary text-primary-foreground"
            disabled={createPost.isPending}
          >
            {createPost.isPending ? (
              <>
                <Loader2 className="size-4 animate-spin" />
                {isDraft ? "Saving…" : "Publishing…"}
              </>
            ) : isDraft ? (
              "Save draft"
            ) : (
              "Publish"
            )}
          </Button>
        </div>
      </form>
    </div>
  );
}
