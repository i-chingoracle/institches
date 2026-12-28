import type { Category, Post, Tag } from "@/lib/backend";

export interface CategoryGroup {
  /** The top-level category that heads this group. */
  parent: Category;
  /** Sub-categories filed directly under `parent`, in list order. */
  children: Category[];
  /**
   * The top-level category's tags, alphabetized case-insensitively. Empty when
   * no tag map is supplied or the category has no tags.
   */
  tags: Tag[];
}

/** Case-insensitive alphabetical comparison by `name`. */
function byName(a: { name: string }, b: { name: string }): number {
  return a.name.localeCompare(b.name, undefined, { sensitivity: "base" });
}

/**
 * Group a flat category list into two-level picker groups.
 *
 * The backend returns categories in a flat list where a sub-category carries an
 * optional `parent` name. Each top-level category heads a group and is followed
 * by its direct sub-categories. A sub-category whose parent is missing from the
 * list is promoted to its own group so no category is ever dropped from the
 * picker.
 *
 * Sub-category names are only unique among siblings, so the same name may
 * appear under different parents; grouping is keyed by the parent name, which
 * keeps each occurrence in its own group.
 *
 * When `tagsByCategory` is supplied (e.g. from `useListAllTags`), each group
 * carries its top-level category's tags, alphabetized case-insensitively, so
 * the picker can render tags indented beneath their category. Without it every
 * group's `tags` is empty, keeping existing callers working unchanged.
 */
export function groupCategories(
  categories: Category[],
  tagsByCategory?: Map<string, Tag[]>,
): CategoryGroup[] {
  const names = new Set(categories.map((category) => category.name));
  const childrenByParent = new Map<string, Category[]>();
  const groups: CategoryGroup[] = [];

  for (const category of categories) {
    const parent = category.parent;
    if (parent && names.has(parent)) {
      const siblings = childrenByParent.get(parent) ?? [];
      siblings.push(category);
      childrenByParent.set(parent, siblings);
    } else {
      groups.push({ parent: category, children: [], tags: [] });
    }
  }

  for (const group of groups) {
    group.children = childrenByParent.get(group.parent.name) ?? [];
    const tags = tagsByCategory?.get(group.parent.name) ?? [];
    group.tags = [...tags].sort(byName);
  }

  groups.sort((a, b) => byName(a.parent, b.parent));
  for (const group of groups) {
    group.children.sort(byName);
  }

  return groups;
}

/**
 * Resolve the group that owns `categoryName`, whether the name is a top-level
 * category or a sub-category. Tags live on the top-level category, so a
 * sub-category resolves to its parent's group. Returns `undefined` when no
 * group carries the name (e.g. while categories are still loading).
 */
export function findCategoryGroup(
  groups: CategoryGroup[],
  categoryName: string,
): CategoryGroup | undefined {
  if (!categoryName) return undefined;
  for (const group of groups) {
    if (group.parent.name === categoryName) return group;
    if (group.children.some((child) => child.name === categoryName)) {
      return group;
    }
  }
  return undefined;
}

/**
 * Build a `Map<categoryName, Tag[]>` from the `listAllTags` pairs, so a caller
 * can pass it straight to `groupCategories`. Each tag list is alphabetized
 * case-insensitively.
 */
export function tagsByCategoryMap(
  pairs: Array<[string, Tag[]]>,
): Map<string, Tag[]> {
  const map = new Map<string, Tag[]>();
  for (const [category, tags] of pairs) {
    map.set(category, [...tags].sort(byName));
  }
  return map;
}

/**
 * Resolve a post's tag ids to the tag names to display, in the order the ids
 * appear on the post. Ids that no longer resolve to a tag (e.g. a deleted tag)
 * are dropped, so a stale id never renders an empty label.
 */
export function resolvePostTagNames(post: Post, tags: Tag[]): string[] {
  const byId = new Map(tags.map((tag) => [tag.id.toString(), tag.name]));
  const names: string[] = [];
  for (const id of post.tagIds ?? []) {
    const name = byId.get(id.toString());
    if (name !== undefined) names.push(name);
  }
  return names;
}

/**
 * Narrow a post list to the posts carrying `tagId`. A `null` tag id means "all
 * tags" and returns the list unchanged, so a category page can clear its filter
 * by passing null.
 */
export function filterPostsByTag(posts: Post[], tagId: bigint | null): Post[] {
  if (tagId === null) return posts;
  const target = tagId.toString();
  return posts.filter((post) =>
    (post.tagIds ?? []).some((id) => id.toString() === target),
  );
}

/**
 * Whether a post filed under `postCategory` belongs to the exact category path
 * `name` + `parent`.
 *
 * The backend stores only the category name on a post, so a name-only lookup
 * returns posts from every same-named category (e.g. Afghans > Crochet and
 * Clothing > Crochet). The flat category list supplies each category's real
 * parent, so a post is attributed to a path only when its name matches and the
 * category it resolves to sits under the same parent.
 *
 * A name that is not in the list (a legacy or orphan category) has no known
 * parent, so it is matched by name alone to keep such posts visible.
 */
export function postBelongsToCategory(
  categories: Category[],
  postCategory: string,
  name: string,
  parent: string | null,
): boolean {
  if (postCategory !== name) return false;
  const resolved = categories.find((category) => category.name === name);
  if (!resolved) return true;
  return (resolved.parent ?? null) === parent;
}

/**
 * Resolve the category a `/category/$name` route points at, using the flat
 * category list as the parent context. A top-level name is unique, so it
 * resolves directly. A sub-category name is only unique among siblings, so the
 * caller may pass the `parent` it navigated from; when given, the entry is
 * matched by name plus that parent so two identically named sub-categories
 * under different parents resolve to their own occurrence. Without a parent
 * hint the first matching entry supplies its parent, preserving the previous
 * behavior for a direct or legacy link.
 *
 * Returns `null` when no category carries the name, so the caller can fall back
 * to a name-only lookup.
 */
export function resolveCategoryContext(
  categories: Category[],
  name: string,
  parentHint?: string | null,
): { category: Category; parent: string | null } | null {
  const match =
    parentHint != null
      ? categories.find(
          (category) =>
            category.name === name && (category.parent ?? null) === parentHint,
        )
      : undefined;
  const resolved =
    match ?? categories.find((category) => category.name === name);
  if (!resolved) return null;
  return { category: resolved, parent: resolved.parent ?? null };
}
