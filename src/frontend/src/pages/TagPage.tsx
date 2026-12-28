import CategoryBreadcrumb from "@/components/CategoryBreadcrumb";
import ErrorState from "@/components/ErrorState";
import PostCard from "@/components/PostCard";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { useFeed, useListAllTags, useListCategories } from "@/lib/api";
import { SortMode } from "@/lib/backend";
import type { Post, Tag } from "@/lib/backend";
import {
  filterPostsByTag,
  resolveCategoryContext,
  resolvePostTagNames,
} from "@/lib/categories";
import { Link, useParams } from "@tanstack/react-router";
import { ChevronLeft, Tag as TagIcon } from "lucide-react";
import { useMemo } from "react";

/** Newest first by nanosecond `createdAt`. */
function byNewest(a: Post, b: Post): number {
  if (a.createdAt === b.createdAt) return 0;
  return a.createdAt > b.createdAt ? -1 : 1;
}

function PostCardSkeleton() {
  return (
    <div
      data-ocid="loading_state"
      className="card-shadow flex gap-4 rounded-3xl border bg-card p-4"
    >
      <div className="flex flex-col items-center gap-2 px-2 py-3">
        <Skeleton className="size-8 rounded-full" />
        <Skeleton className="h-4 w-6" />
        <Skeleton className="size-8 rounded-full" />
      </div>
      <div className="flex-1 space-y-3 py-1">
        <Skeleton className="h-3 w-40" />
        <Skeleton className="h-5 w-3/4" />
        <Skeleton className="h-4 w-1/2" />
      </div>
    </div>
  );
}

/**
 * Public tag results page. Resolves the tag by its app-wide unique id, then
 * lists every published post carrying that tag across the app, newest first.
 *
 * The backend has no posts-by-tag query, so the page reads the public feed
 * (`getFeed`, which returns every published post) and filters client-side by
 * `tagIds`. `listAllPosts` is admin-only, so it is never used here — this page
 * must work for anonymous visitors.
 */
export default function TagPage() {
  const { tagId } = useParams({ strict: false });
  const tagIdText = tagId ?? "";
  const { data: allTags, isLoading: tagsLoading } = useListAllTags();
  const { data: categories } = useListCategories();
  const {
    data: feedPosts,
    isLoading: postsLoading,
    isError: postsError,
    refetch: postsRefetch,
  } = useFeed(SortMode.new);

  const resolved = useMemo(() => {
    for (const [categoryName, tags] of allTags ?? []) {
      const tag = tags.find((entry) => entry.id.toString() === tagIdText);
      if (tag) return { tag, categoryName };
    }
    return null;
  }, [allTags, tagIdText]);

  const tag: Tag | null = resolved?.tag ?? null;
  const categoryName = resolved?.categoryName ?? "";
  const categoryContext = useMemo(
    () => resolveCategoryContext(categories ?? [], categoryName),
    [categories, categoryName],
  );
  const parentName = categoryContext?.parent ?? null;

  // The tag's own category tags, so each card can resolve its tag names to
  // links without a per-card lookup.
  const categoryTags = useMemo(
    () => (allTags ?? []).find(([name]) => name === categoryName)?.[1] ?? [],
    [allTags, categoryName],
  );

  const posts = useMemo(() => {
    if (!tag) return [] as Post[];
    return filterPostsByTag(feedPosts ?? [], tag.id).sort(byNewest);
  }, [feedPosts, tag]);

  const loading = tagsLoading || postsLoading;

  if (!tagsLoading && !tag) {
    return (
      <div data-ocid="tag_page" className="container py-8">
        <div
          data-ocid="tag.not_found_state"
          className="card-shadow flex flex-col items-center gap-3 rounded-3xl border bg-card px-6 py-16 text-center"
        >
          <TagIcon
            className="size-8 text-muted-foreground"
            aria-hidden="true"
          />
          <h1 className="font-display text-2xl font-bold text-foreground">
            Tag not found
          </h1>
          <p className="max-w-md text-sm text-muted-foreground">
            This tag may have been renamed or removed. Browse the feed to find
            other posts.
          </p>
          <Button
            asChild
            data-ocid="tag.back_home_button"
            className="mt-2 rounded-full bg-primary text-primary-foreground"
          >
            <Link to="/">Back to the feed</Link>
          </Button>
        </div>
      </div>
    );
  }

  return (
    <div data-ocid="tag_page" className="container py-8">
      <header data-ocid="tag_header" className="mb-6">
        {categoryName ? (
          <Link
            to="/category/$name"
            params={{ name: categoryName }}
            search={{ parent: parentName ?? "" }}
            data-ocid="tag.category_link"
            className="mb-2 inline-flex items-center gap-1 text-sm text-muted-foreground transition-colors hover:text-primary"
          >
            <ChevronLeft className="size-4" aria-hidden="true" />
            Back to {categoryName}
          </Link>
        ) : null}
        <div className="flex items-center gap-3">
          <h1 className="font-display text-3xl font-bold text-foreground">
            {tag ? `Posts tagged "${tag.name}"` : "Posts tagged"}
          </h1>
          <Badge
            variant="secondary"
            data-ocid="tag.post_count"
            className="rounded-full"
          >
            {posts.length} {posts.length === 1 ? "post" : "posts"}
          </Badge>
        </div>
        {categoryName ? (
          <p className="mt-1 text-sm text-muted-foreground">
            Every post tagged {tag?.name ?? ""} in {categoryName}, newest first.
          </p>
        ) : null}
      </header>

      {loading ? (
        <div data-ocid="tag_list" className="space-y-4">
          {["a", "b", "c"].map((k) => (
            <PostCardSkeleton key={k} />
          ))}
        </div>
      ) : postsError ? (
        <ErrorState
          dataOcid="tag.error_state"
          title="Couldn't load this tag"
          description="We hit a problem loading posts for this tag. Please try again."
          onRetry={() => {
            void postsRefetch();
          }}
        />
      ) : posts.length === 0 ? (
        <div
          data-ocid="tag.empty_state"
          className="card-shadow flex flex-col items-center gap-3 rounded-3xl border bg-card px-6 py-16 text-center"
        >
          <TagIcon
            className="size-8 text-muted-foreground"
            aria-hidden="true"
          />
          <h2 className="font-display text-xl font-bold text-foreground">
            No posts tagged {tag?.name ?? "this tag"} yet
          </h2>
          <p className="max-w-md text-sm text-muted-foreground">
            Be the first to share a project with this tag.
          </p>
          <Button
            asChild
            data-ocid="tag.create_post_button"
            className="mt-2 rounded-full bg-primary text-primary-foreground"
          >
            <Link to="/create-post">Create a post</Link>
          </Button>
        </div>
      ) : (
        <div data-ocid="tag_list" className="space-y-4">
          {posts.map((post) => (
            <PostCard
              key={post.id.toString()}
              post={post}
              tagNames={resolvePostTagNames(post, categoryTags)}
            />
          ))}
        </div>
      )}
    </div>
  );
}
