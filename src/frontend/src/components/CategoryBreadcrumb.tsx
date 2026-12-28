import { useListAllTags, useListCategories } from "@/lib/api";
import { resolveCategoryContext } from "@/lib/categories";
import { cn } from "@/lib/utils";
import { Link } from "@tanstack/react-router";
import { useMemo } from "react";

interface CategoryBreadcrumbProps {
  /** The post's category name (a single Text on the post). */
  category: string;
  /** Optional parent hint when the caller already knows the parent name. */
  parentHint?: string | null;
  /**
   * The post's tag names, rendered as small links beside the category link.
   * Empty or omitted renders nothing extra.
   */
  tags?: string[];
  /** Extra classes applied to the wrapping element. */
  className?: string;
  /** Deterministic test marker for the wrapping element. */
  "data-ocid"?: string;
}

/**
 * Render a post's category as a hyperlinked breadcrumb, with the post's tags as
 * small links beside it.
 *
 * A sub-category renders `Top Category > SubCategory`, each part linking to its
 * own category page (the sub-category link carries `?parent=`). A top-level
 * category renders just that category as a single link. An unknown category
 * falls back to the plain name linking to `/category/<name>`.
 *
 * Each tag is a real link to `/tag/<tagId>`, resolved from the tag's name and
 * the post's category (tag ids are app-wide unique, so the id disambiguates
 * same-named tags in different categories). A tag that no longer resolves to a
 * definition renders as a plain label so a stale name never becomes a dead
 * link. Tags are optional: when the post carries none, only the category link
 * shows.
 */
export default function CategoryBreadcrumb({
  category,
  parentHint,
  tags,
  className,
  "data-ocid": dataOcid,
}: CategoryBreadcrumbProps) {
  const { data: categories } = useListCategories();
  const { data: allTags } = useListAllTags();
  const name = category.trim();

  const context = useMemo(
    () => resolveCategoryContext(categories ?? [], name, parentHint),
    [categories, name, parentHint],
  );
  const parent = context?.parent ?? null;
  const tagNames = (tags ?? []).filter((tag) => tag.trim().length > 0);

  // Resolve a tag name to its app-wide unique id using the post's category's
  // tags. Tag names are unique within a category, so the first match is the
  // right one; a name with no definition stays a plain label.
  const tagIdByName = useMemo(() => {
    const categoryTags =
      (allTags ?? []).find(([categoryName]) => categoryName === name)?.[1] ??
      [];
    return new Map(categoryTags.map((tag) => [tag.name, tag.id]));
  }, [allTags, name]);

  if (!name) return null;

  return (
    <span
      data-ocid={dataOcid}
      className={cn(
        "inline-flex flex-wrap items-center gap-1 text-sm",
        className,
      )}
    >
      {parent ? (
        <>
          <Link
            to="/category/$name"
            params={{ name: parent }}
            className="font-medium text-primary hover:underline"
          >
            {parent}
          </Link>
          <span aria-hidden="true" className="text-muted-foreground">
            &gt;
          </span>
          <Link
            to="/category/$name"
            params={{ name }}
            search={{ parent }}
            className="font-medium text-primary hover:underline"
          >
            {name}
          </Link>
        </>
      ) : (
        <Link
          to="/category/$name"
          params={{ name }}
          className="font-medium text-primary hover:underline"
        >
          {name}
        </Link>
      )}
      {tagNames.length > 0 ? (
        <span
          data-ocid="post_tags"
          className="ml-1 inline-flex flex-wrap items-center gap-1"
        >
          {tagNames.map((tag) => {
            const tagId = tagIdByName.get(tag);
            const pillClass =
              "inline-flex items-center rounded-full border border-border/70 bg-accent/10 px-2 py-0.5 text-[11px] font-medium leading-none text-muted-foreground";
            if (tagId === undefined) {
              return (
                <span key={tag} className={pillClass}>
                  {tag}
                </span>
              );
            }
            return (
              <Link
                key={tag}
                to="/tag/$tagId"
                params={{ tagId: tagId.toString() }}
                data-ocid="post_tag_link"
                onClick={(event) => event.stopPropagation()}
                className={cn(
                  pillClass,
                  "transition-colors hover:border-primary hover:text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                )}
              >
                {tag}
              </Link>
            );
          })}
        </span>
      ) : null}
    </span>
  );
}
