import ErrorState from "@/components/ErrorState";
import { Skeleton } from "@/components/ui/skeleton";
import { useGetPostsByCategory, useListCategories } from "@/lib/api";
import type { Category } from "@/lib/backend";
import { postBelongsToCategory } from "@/lib/categories";
import { Link } from "@tanstack/react-router";

/**
 * Real post count for a single category, derived from the posts the backend
 * returns for it. Renders nothing when the category has zero posts.
 *
 * The backend filters posts by category name only, so a same-named category
 * under another parent leaks into the result. `categories` supplies each
 * category's real parent, so only posts filed under this exact path are
 * counted.
 */
function CategoryCount({
  name,
  parent,
  categories,
}: {
  name: string;
  parent: string | null;
  categories: Category[];
}) {
  const { data: posts } = useGetPostsByCategory(name);
  const count = (posts ?? []).filter((post) =>
    postBelongsToCategory(categories, post.category, name, parent),
  ).length;
  if (count === 0) return null;
  return (
    <span className="text-xs text-muted-foreground">
      {count} {count === 1 ? "post" : "posts"}
    </span>
  );
}

/**
 * One top-level category row: the category name and its real post count are a
 * link to the category's own page.
 */
function CategoryRow({
  category,
  index,
  categories,
  onSelect,
}: {
  category: Category;
  index: number;
  categories: Category[];
  onSelect?: () => void;
}) {
  return (
    <li>
      <Link
        to="/category/$name"
        params={{ name: category.name }}
        onClick={onSelect}
        data-ocid={`category_list.item.${index + 1}`}
        className="flex min-w-0 items-center justify-between rounded-lg px-2 py-2 text-sm transition-colors hover:bg-accent/15"
      >
        <span className="truncate font-medium text-foreground">
          {category.name}
        </span>
        <CategoryCount
          name={category.name}
          parent={category.parent ?? null}
          categories={categories}
        />
      </Link>
    </li>
  );
}

/**
 * The full category list with real post counts, rendered as a flat list of
 * top-level categories. Rendered inside the top-nav hamburger menu so
 * categories are reachable from every page.
 *
 * A category whose `parent` names a category that is not in the list (an
 * orphan) is shown as a top-level entry so it is never hidden.
 */
export default function CategorySidebar({
  onSelect,
}: {
  onSelect?: () => void;
}) {
  const { data: categories, isLoading, isError, refetch } = useListCategories();

  if (isError) {
    return (
      <ErrorState
        dataOcid="category_list.error_state"
        title="Couldn't load categories"
        description="We couldn't fetch the category list. Please try again."
        onRetry={() => void refetch()}
      />
    );
  }

  if (isLoading) {
    return (
      <div className="space-y-3" data-ocid="category_list.loading_state">
        {["a", "b", "c", "d", "e"].map((k) => (
          <Skeleton key={k} className="h-5 w-full" />
        ))}
      </div>
    );
  }

  const all = categories ?? [];
  const names = new Set(all.map((category) => category.name));
  const topLevel = all.filter(
    (category) => !category.parent || !names.has(category.parent),
  );

  return (
    <ul className="space-y-1" data-ocid="category_list.list">
      {topLevel.map((category, i) => (
        <CategoryRow
          key={category.name}
          category={category}
          index={i}
          categories={all}
          onSelect={onSelect}
        />
      ))}
    </ul>
  );
}
