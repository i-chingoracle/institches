import CategoryBreadcrumb from "@/components/CategoryBreadcrumb";
import ErrorState from "@/components/ErrorState";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { useAuth } from "@/hooks/useAuth";
import {
  useGetCategory,
  useGetPostsByCategory,
  useGetUserProfile,
  useListCategories,
  useListTags,
  useVotePost,
} from "@/lib/api";
import type { Post } from "@/lib/backend";
import {
  filterPostsByTag,
  postBelongsToCategory,
  resolveCategoryContext,
  resolvePostTagNames,
} from "@/lib/categories";
import { formatStitcherName } from "@/lib/format";
import { cn } from "@/lib/utils";
import * as routerModule from "@tanstack/react-router";
import { Link, useParams } from "@tanstack/react-router";
import {
  AlertCircle,
  ArrowBigDown,
  ArrowBigUp,
  ChevronLeft,
  MessageCircle,
} from "lucide-react";
import { useMemo, useState } from "react";

/** Human-friendly relative time from a bigint nanosecond timestamp. */
function relativeTime(createdAt: bigint): string {
  const now = BigInt(Date.now()) * 1_000_000n;
  const diffMs = Number((now - createdAt) / 1_000_000n);
  if (diffMs < 60_000) return "just now";
  const mins = Math.floor(diffMs / 60_000);
  if (mins < 60) return `${mins}m ago`;
  const hours = Math.floor(mins / 60);
  if (hours < 24) return `${hours}h ago`;
  const days = Math.floor(hours / 24);
  if (days < 7) return `${days}d ago`;
  const weeks = Math.floor(days / 7);
  if (weeks < 5) return `${weeks}w ago`;
  const months = Math.floor(days / 30);
  if (months < 12) return `${months}mo ago`;
  return `${Math.floor(days / 365)}y ago`;
}

function VoteRail({
  post,
  onVote,
}: {
  post: Post;
  onVote: (value: bigint) => void;
}) {
  return (
    <div
      data-ocid="vote_rail"
      className="flex flex-col items-center gap-1 rounded-2xl bg-accent/10 px-2 py-3"
    >
      <Button
        variant="ghost"
        size="icon"
        type="button"
        data-ocid="vote_up_button"
        aria-label="Upvote"
        className="size-8 rounded-full text-accent hover:bg-accent/20 hover:text-accent"
        onClick={() => onVote(1n)}
      >
        <ArrowBigUp className="size-5" />
      </Button>
      <span
        data-ocid="vote_score"
        className="min-w-6 text-center font-display text-base font-bold text-foreground"
      >
        {post.score.toString()}
      </span>
      <Button
        variant="ghost"
        size="icon"
        type="button"
        data-ocid="vote_down_button"
        aria-label="Downvote"
        className="size-8 rounded-full text-muted-foreground hover:bg-accent/20 hover:text-accent"
        onClick={() => onVote(-1n)}
      >
        <ArrowBigDown className="size-5" />
      </Button>
    </div>
  );
}

function PostCard({
  post,
  tagNames,
}: {
  post: Post;
  tagNames: string[];
}) {
  const { isAuthenticated, login } = useAuth();
  const votePost = useVotePost();
  const { data: author } = useGetUserProfile(post.author);
  const [_pending, setPending] = useState<bigint | null>(null);
  const [voteError, setVoteError] = useState<string | null>(null);
  const authorName = author?.username ?? post.author.toString().slice(0, 8);
  const displayName = formatStitcherName(authorName);

  const handleVote = (value: bigint) => {
    if (!isAuthenticated) {
      login();
      return;
    }
    setPending(value);
    setVoteError(null);
    votePost.mutate(
      { postId: post.id, value },
      {
        onSettled: () => setPending(null),
        onError: (err) =>
          setVoteError(
            err instanceof Error
              ? err.message
              : "Couldn't record your vote. Please try again.",
          ),
      },
    );
  };

  const thumbnail = post.images[0]?.blob.getDirectURL();

  return (
    <article
      data-ocid="post_card"
      className="card-shadow flex gap-4 rounded-3xl border bg-card p-4 transition-smooth hover:card-shadow-hover"
    >
      <VoteRail post={post} onVote={handleVote} />

      <div className="flex min-w-0 flex-1 flex-col gap-2">
        {voteError && (
          <p
            data-ocid="vote_error_state"
            className="flex items-start gap-2 rounded-lg border border-destructive/30 bg-destructive/10 px-3 py-2 text-sm text-destructive"
          >
            <AlertCircle className="mt-0.5 size-4 shrink-0" />
            <span className="min-w-0-safe break-safe">{voteError}</span>
          </p>
        )}
        <div className="flex items-center gap-2 text-xs text-muted-foreground">
          <span data-ocid="post_author" className="font-medium text-foreground">
            u/{displayName}
          </span>
          <span aria-hidden="true">·</span>
          <span data-ocid="post_time">{relativeTime(post.createdAt)}</span>
        </div>

        <div className="flex gap-4">
          <div className="min-w-0 flex-1">
            <h3 className="font-display text-lg font-bold leading-snug text-foreground">
              <Link
                to="/post/$id"
                params={{ id: post.id.toString() }}
                data-ocid="post_title_link"
                className="hover:text-primary"
              >
                {post.title}
              </Link>
            </h3>
            {post.body ? (
              <p className="mt-1 line-clamp-2 text-sm text-muted-foreground">
                {post.body}
              </p>
            ) : null}
          </div>

          {thumbnail ? (
            <Link
              to="/post/$id"
              params={{ id: post.id.toString() }}
              data-ocid="post_thumbnail"
              className="shrink-0"
              aria-label={`View ${post.title}`}
            >
              <img
                src={thumbnail}
                alt=""
                className="h-20 w-28 rounded-xl object-cover"
              />
            </Link>
          ) : null}
        </div>

        <div className="mt-1 flex items-center gap-3">
          <CategoryBreadcrumb
            category={post.category}
            tags={tagNames}
            data-ocid="post_category"
          />
          <span
            data-ocid="post_comment_count"
            className="inline-flex items-center gap-1 text-xs text-muted-foreground"
          >
            <MessageCircle className="size-3.5" />
            {post.commentCount.toString()}
          </span>
        </div>
      </div>
    </article>
  );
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
 * The parent a category link was opened from, read from the route's search
 * params. The link carries the parent so two identically named sub-categories
 * under different parents resolve to their own occurrence.
 *
 * The router's `useSearch` hook is called when it is available, but the lookup
 * is guarded: some harnesses mock `@tanstack/react-router` with only the
 * exports they need, and a direct `useSearch` import would throw at render time
 * there. When the hook is absent the URL query string is the fallback, so the
 * page still renders and a real link's `?parent=` is still honored.
 */
function useParentHint(): string | null {
  let search: Record<string, unknown> = {};
  try {
    const hook = (routerModule as { useSearch?: unknown }).useSearch;
    if (typeof hook === "function") {
      search = (hook as (opts: { strict: boolean }) => Record<string, unknown>)(
        {
          strict: false,
        },
      );
    }
  } catch {
    search = {};
  }
  const fromRouter = typeof search.parent === "string" ? search.parent : "";
  if (fromRouter) return fromRouter;
  if (typeof window !== "undefined") {
    const fromUrl = new URLSearchParams(window.location.search).get("parent");
    if (fromUrl) return fromUrl;
  }
  return null;
}

export default function CategoryPage() {
  const { name } = useParams({ strict: false });
  const categoryName = name ?? "";
  const parentHint = useParentHint();
  const { data: categories } = useListCategories();
  // Sub-category names are only unique among siblings, so resolve the parent
  // context from the flat list and pass it to the backend lookup. A top-level
  // name resolves to a null parent; an unknown name falls back to a name-only
  // lookup so the page still renders its own posts.
  const context = useMemo(
    () => resolveCategoryContext(categories ?? [], categoryName, parentHint),
    [categories, categoryName, parentHint],
  );
  const parentContext = context?.parent ?? null;
  const {
    data: category,
    isLoading: categoryLoading,
    isError: categoryError,
    refetch: categoryRefetch,
  } = useGetCategory(categoryName, parentContext);
  const {
    data: ownPosts,
    isLoading: postsLoading,
    isError: postsError,
    refetch: postsRefetch,
  } = useGetPostsByCategory(categoryName);
  const { data: tags } = useListTags(categoryName);

  const [selectedTagId, setSelectedTagId] = useState<bigint | null>(null);

  const all = categories ?? [];
  const parentName = category?.parent ?? parentContext;
  const parent = parentName
    ? all.find((entry) => entry.name === parentName)
    : undefined;

  // The backend matches posts by category name only, so a same-named category
  // under another parent leaks in. Keep only posts filed under this exact path
  // (name + parent) so the page never shows another category's posts.
  const ownPostsFiltered = (ownPosts ?? []).filter((post) =>
    postBelongsToCategory(all, post.category, categoryName, parentContext),
  );

  const tagList = tags ?? [];
  // A selected tag that no longer exists (deleted while the page is open) is
  // treated as "all" so the list never silently empties.
  const activeTagId =
    selectedTagId !== null &&
    tagList.some((tag) => tag.id.toString() === selectedTagId.toString())
      ? selectedTagId
      : null;
  const visiblePosts = filterPostsByTag(ownPostsFiltered, activeTagId);
  const totalCount = ownPostsFiltered.length;
  const visibleCount = visiblePosts.length;

  const loading = categoryLoading || postsLoading;

  return (
    <div data-ocid="category_page" className="container py-8">
      <header data-ocid="category_header" className="mb-6">
        {parent ? (
          <Link
            to="/category/$name"
            params={{ name: parent.name }}
            data-ocid="category_parent_link"
            className="mb-2 inline-flex items-center gap-1 text-sm text-muted-foreground transition-colors hover:text-primary"
          >
            <ChevronLeft className="size-4" aria-hidden="true" />
            Back to {parent.name}
          </Link>
        ) : null}
        <div className="flex items-center gap-3">
          <h1 className="font-display text-3xl font-bold text-foreground">
            {categoryName}
          </h1>
          <Badge
            variant="secondary"
            data-ocid="category_post_count"
            className="rounded-full"
          >
            {totalCount} {totalCount === 1 ? "post" : "posts"}
          </Badge>
        </div>
        {category ? (
          <p className="mt-1 text-sm text-muted-foreground">
            Community posts filed under {category.name}.
          </p>
        ) : null}
      </header>

      {tagList.length > 0 ? (
        <nav
          data-ocid="tag_filter"
          aria-label="Filter posts by tag"
          className="mb-6 flex flex-wrap items-center gap-2"
        >
          <button
            type="button"
            data-ocid="tag_filter.all"
            aria-pressed={activeTagId === null}
            onClick={() => setSelectedTagId(null)}
            className={cn(
              "rounded-full border px-3 py-1.5 text-sm font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
              activeTagId === null
                ? "border-primary bg-primary text-primary-foreground"
                : "border-border bg-card text-foreground hover:border-primary hover:text-primary",
            )}
          >
            All
          </button>
          {tagList.map((tag) => {
            const active = activeTagId?.toString() === tag.id.toString();
            return (
              <button
                key={tag.id.toString()}
                type="button"
                data-ocid={`tag_filter.${tag.name}`}
                aria-pressed={active}
                onClick={() => setSelectedTagId(tag.id)}
                className={cn(
                  "rounded-full border px-3 py-1.5 text-sm font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                  active
                    ? "border-primary bg-primary text-primary-foreground"
                    : "border-border bg-card text-foreground hover:border-primary hover:text-primary",
                )}
              >
                {tag.name}
              </button>
            );
          })}
          {activeTagId !== null ? (
            <span
              data-ocid="tag_filter.count"
              className="text-sm text-muted-foreground"
            >
              {visibleCount} {visibleCount === 1 ? "post" : "posts"}
            </span>
          ) : null}
        </nav>
      ) : null}

      {loading ? (
        <div data-ocid="category_list" className="space-y-4">
          {["a", "b", "c"].map((k) => (
            <PostCardSkeleton key={k} />
          ))}
        </div>
      ) : postsError || categoryError ? (
        <ErrorState
          dataOcid="category.error_state"
          title="Couldn't load this category"
          description={`We hit a problem loading posts in “${categoryName}”. Please try again.`}
          onRetry={() => {
            void postsRefetch();
            void categoryRefetch();
          }}
        />
      ) : totalCount === 0 ? (
        <div
          data-ocid="empty_state"
          className="card-shadow flex flex-col items-center gap-3 rounded-3xl border bg-card px-6 py-16 text-center"
        >
          <h2 className="font-display text-xl font-bold text-foreground">
            No posts in {categoryName} yet
          </h2>
          <p className="max-w-md text-sm text-muted-foreground">
            Be the first to share a project, pattern, or tip in this category.
          </p>
          <Button
            asChild
            data-ocid="create_post_button"
            className="mt-2 rounded-full bg-primary text-primary-foreground"
          >
            <Link to="/create-post">Create a post</Link>
          </Button>
        </div>
      ) : visibleCount === 0 ? (
        <div
          data-ocid="tag_filter.empty_state"
          className="card-shadow flex flex-col items-center gap-3 rounded-3xl border bg-card px-6 py-16 text-center"
        >
          <h2 className="font-display text-xl font-bold text-foreground">
            No posts tagged with this tag yet
          </h2>
          <p className="max-w-md text-sm text-muted-foreground">
            Try another tag, or clear the filter to see every post in{" "}
            {categoryName}.
          </p>
          <Button
            type="button"
            variant="outline"
            data-ocid="tag_filter.clear_button"
            onClick={() => setSelectedTagId(null)}
            className="mt-2 rounded-full"
          >
            Show all posts
          </Button>
        </div>
      ) : (
        <div data-ocid="category_list" className="space-y-4">
          {visiblePosts.map((post) => (
            <PostCard
              key={post.id.toString()}
              post={post}
              tagNames={resolvePostTagNames(post, tagList)}
            />
          ))}
        </div>
      )}
    </div>
  );
}
