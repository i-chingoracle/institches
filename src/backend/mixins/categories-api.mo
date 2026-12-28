import Map "mo:core/Map";
import Types "../types/categories";
import CategoriesLib "../lib/categories";

// Public read-only category API. Each returned category carries its optional
// `parent`, so the caller can reconstruct the two-level hierarchy. Tags are
// read-only here; admins manage them through the admin API.
mixin (
  categories : Map.Map<Types.CategoryKey, Types.Category>,
  tagStore : Types.TagStore,
) {
  public query func listCategories() : async [Types.Category] {
    CategoriesLib.listCategories(categories);
  };

  // Resolves a category by name. `parent` scopes the lookup: when it is given,
  // the name is resolved among that parent's direct sub-categories; when it is
  // `null`, the name is resolved as a top-level category. This keeps
  // identically named sub-categories under different parents distinguishable.
  public query func getCategory(name : Text, parent : ?Text) : async ?Types.Category {
    CategoriesLib.getCategory(categories, name, parent);
  };

  // Returns a category's tags, alphabetized case-insensitively.
  public query func listTags(category : Text) : async [Types.Tag] {
    CategoriesLib.listTags(tagStore, category);
  };

  // Returns every category's tags as (category, tags) pairs, tags alphabetized.
  public query func listAllTags() : async [(Text, [Types.Tag])] {
    CategoriesLib.listAllTags(tagStore);
  };
};
