import ErrorState from "@/components/ErrorState";
import PostCard from "@/components/PostCard";
import { Skeleton } from "@/components/ui/skeleton";
import { useFeed, useGetSettings, useSearchPosts } from "@/lib/api";
import { SortMode } from "@/lib/backend";
import { cn } from "@/lib/utils";
import type { FeedSort } from "@/types";
import { useSearch } from "@tanstack/react-router";
import { SearchX } from "lucide-react";
import { useEffect, useState } from "react";

const SORTS: { value: FeedSort; label: string }[] = [
  { value: SortMode.hot, label: "Hot" },
  { value: SortMode.new, label: "New" },
  { value: SortMode.top, label: "Top" },
];

export default function HomePage() {
  const { q } = useSearch({ from: "/" });
  const [sort, setSort] = useState<FeedSort>(SortMode.new);
  const [userSelected, setUserSelected] = useState(false);

  const settingsQuery = useGetSettings();
  const feedQuery = useFeed(sort);
  const searchQuery = useSearchPosts(q);
  const isSearching = q.trim().length > 0;

  // Apply the Admin-configured site default sort on first load, unless the
  // user has already picked a tab. Falls back to the hardcoded New default
  // when settings are unavailable.
  useEffect(() => {
    if (userSelected) return;
    const defaultSort = settingsQuery.data?.defaultSort;
    if (defaultSort !== undefined) {
      setSort(defaultSort);
    }
  }, [settingsQuery.data, userSelected]);

  const posts = isSearching ? searchQuery.data : feedQuery.data;
  const isLoading = isSearching ? searchQuery.isLoading : feedQuery.isLoading;
  const isError = isSearching ? searchQuery.isError : feedQuery.isError;
  const refetch = isSearching ? searchQuery.refetch : feedQuery.refetch;

  return (
    <div data-ocid="home_page" className="container py-8">
      {/* Main feed */}
      <section className="min-w-0" data-ocid="feed">
        {isSearching ? (
          <div className="mb-4 flex items-center gap-2 text-muted-foreground">
            <SearchX className="size-4" />
            <span>
              Results for <strong className="text-foreground">“{q}”</strong>
            </span>
          </div>
        ) : (
          <div
            data-ocid="feed.sort_tabs"
            className="mb-4 inline-flex items-center gap-1 rounded-full border bg-card p-1 card-shadow"
            role="tablist"
            aria-label="Sort feed"
          >
            {SORTS.map((s) => (
              <button
                key={s.value}
                type="button"
                role="tab"
                aria-selected={sort === s.value}
                data-ocid={`feed.sort_tab.${s.value}`}
                onClick={() => {
                  setUserSelected(true);
                  setSort(s.value);
                }}
                className={cn(
                  "rounded-full px-4 py-1.5 text-sm font-medium transition-colors",
                  sort === s.value
                    ? "bg-primary text-primary-foreground"
                    : "text-muted-foreground hover:text-foreground",
                )}
              >
                {s.label}
              </button>
            ))}
          </div>
        )}

        {isLoading ? (
          <div
            className="space-y-4"
            data-ocid="feed.loading_state"
            aria-busy="true"
          >
            {["a", "b", "c", "d"].map((k) => (
              <div
                key={k}
                className="flex gap-4 rounded-2xl border bg-card p-4"
              >
                <Skeleton className="h-24 w-12 rounded-xl" />
                <div className="flex-1 space-y-3">
                  <Skeleton className="h-4 w-24" />
                  <Skeleton className="h-5 w-3/4" />
                  <Skeleton className="h-4 w-1/2" />
                </div>
              </div>
            ))}
          </div>
        ) : isError ? (
          <ErrorState
            dataOcid="feed.error_state"
            title={
              isSearching
                ? "Couldn't load search results"
                : "Couldn't load the feed"
            }
            description={
              isSearching
                ? `We hit a problem searching for “${q}”. Please try again.`
                : "Something went wrong while fetching the latest posts. Please try again."
            }
            onRetry={() => void refetch()}
          />
        ) : posts && posts.length > 0 ? (
          <div className="space-y-4" data-ocid="feed.list">
            {posts.map((post) => (
              <PostCard key={post.id.toString()} post={post} />
            ))}
          </div>
        ) : (
          <div
            data-ocid="feed.empty_state"
            className="rounded-2xl border bg-card p-10 text-center"
          >
            <p className="font-display text-lg font-semibold text-foreground">
              {isSearching ? "No posts found" : "No posts yet"}
            </p>
            <p className="mt-1 text-sm text-muted-foreground">
              {isSearching
                ? `Nothing matched “${q}”. Try a different search.`
                : "Be the first to share a stitch with the community."}
            </p>
          </div>
        )}
      </section>
    </div>
  );
}
