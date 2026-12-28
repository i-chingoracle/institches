import Map "mo:core/Map";

module {
  // A category in the app's category model.
  //
  // Historically this was a two-level hierarchy: `parent` was the name of the
  // parent category, or `null` for a top-level category. Sub-categories are now
  // RETIRED as a user-facing concept and replaced by tags (see `Tag` below).
  //
  // After the category-tags migration every category is top-level
  // (`parent = null`): each existing sub-category row is converted into a `Tag`
  // under its former parent category, its posts keep that tag, and the
  // sub-category rows are removed. The `parent` field is retained (always
  // `null` after migration) so the existing stable map and the existing
  // migration chain stay valid.
  //
  // Name uniqueness: a top-level category name is unique across all top-level
  // categories.
  public type Category = {
    name : Text;
    parent : ?Text;
    createdAt : Int;
  };

  // The storage key for a category. The first element is the parent name (the
  // empty string for a top-level category) and the second is the category name.
  // Kept unchanged so the existing stable map and migration chain stay valid;
  // after migration every stored category is top-level, keyed as ("", name).
  public type CategoryKey = (Text, Text);

  // A tag belonging to exactly one top-level category.
  //
  // `id` is a stable, app-wide unique identity so renaming a tag never orphans
  // posts: a post references tags by `id`, and a rename only changes `name`.
  // `name` is the display name, unique within its category.
  public type Tag = {
    id : Nat;
    name : Text;
    createdAt : Int;
  };

  // The maximum number of tags a single top-level category may define. A
  // create that would exceed this is refused with the reason text
  // "A category can have at most 6 tags".
  public let MAX_TAGS_PER_CATEGORY : Nat = 6;

  // Storage shape for tags: a stable map keyed by the top-level category name,
  // whose value is that category's ordered list of tags. A tag belongs to
  // exactly one category because it lives only in that category's list.
  public type TagStore = Map.Map<Text, [Tag]>;

  // Admin tag API surface (implemented by the categories mixin in a later
  // stage; declared here so the domain, backup and composition stages share one
  // contract):
  //
  //   createTag(category : Text, name : Text) : async Result.Result<Tag, Text>
  //     Admin-gated. Creates a tag under `category`. Refused with the reason
  //     "A category can have at most 6 tags" when the category already holds
  //     MAX_TAGS_PER_CATEGORY tags.
  //
  //   renameTag(category : Text, tagId : Nat, name : Text) : async Result.Result<Tag, Text>
  //     Admin-gated. Renames a tag in place; the tag keeps its `id`, so posts
  //     referencing it are unaffected.
  //
  //   deleteTag(category : Text, tagId : Nat) : async Result.Result<(), Text>
  //     Admin-gated. Deletes a tag; posts that carried it lose that tag id.
  //
  //   listTags(category : Text) : async [Tag]
  //     Public read. Returns the category's tags (alphabetized by name).
  //
  // The 6-tag cap refusal reason text is exactly:
  //   "A category can have at most 6 tags"
  public let TAG_LIMIT_REASON : Text = "A category can have at most 6 tags";
};
