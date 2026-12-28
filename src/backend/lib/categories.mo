import Map "mo:core/Map";
import Runtime "mo:core/Runtime";
import Time "mo:core/Time";
import Result "mo:core/Result";
import Text "mo:core/Text";
import Types "../types/categories";

// Category domain logic over Map<CategoryKey, Category>, keyed by the
// (parent, name) pair. The hierarchy is two-level only: a category may
// optionally belong to one parent category, and a sub-category can never itself
// be a parent.
//
// Name uniqueness is scoped: a top-level category name is unique across all
// top-level categories, while a sub-category name only needs to be unique among
// the direct sub-categories of the same parent. Mutations validate the parent
// assignment and reject cycles, over-deep nesting, and a parent that already
// holds MAX_SUB_CATEGORIES direct sub-categories.
module {
  // Maximum number of direct sub-categories a single top-level category may
  // have. A parent at this limit rejects a 7th sub-category with a clear reason
  // naming the limit. The limit applies only to new creates and moves; existing
  // parent/child assignments are never rewritten.
  public let MAX_SUB_CATEGORIES : Nat = 6;

  // Builds the storage key for a category name under an optional parent.
  public func keyFor(name : Text, parent : ?Text) : Types.CategoryKey {
    (parent ?? "", name);
  };

  // Counts the direct sub-categories of `parentName`.
  public func countChildren(categories : Map.Map<Types.CategoryKey, Types.Category>, parentName : Text) : Nat {
    var count = 0;
    for ((_key, category) in categories.entries()) {
      switch (category.parent) {
        case (?p) { if (p == parentName) { count += 1 } };
        case null {};
      };
    };
    count;
  };

  // Validates that `parent` may be assigned to a category named `name`.
  public func validateParent(categories : Map.Map<Types.CategoryKey, Types.Category>, name : Text, parent : ?Text) {
    switch (parent) {
      case null {};
      case (?parentName) {
        if (parentName == name) {
          Runtime.trap("A category cannot be its own parent");
        };
        switch (categories.get(keyFor(parentName, null))) {
          case null { Runtime.trap("Parent category not found") };
          case (?parentCategory) {
            switch (parentCategory.parent) {
              case (?_) { Runtime.trap("A sub-category cannot be a parent") };
              case null {};
            };
          };
        };
      };
    };
  };

  // Creates a category with an optional parent. Rejects a duplicate name among
  // its siblings (a top-level name already used by a top-level category, or a
  // sub-category name already used under the same parent), a missing parent, a
  // parent that is itself a sub-category, and a parent that already has
  // MAX_SUB_CATEGORIES direct sub-categories.
  public func createCategory(categories : Map.Map<Types.CategoryKey, Types.Category>, name : Text, parent : ?Text) : Types.Category {
    validateParent(categories, name, parent);
    switch (parent) {
      case (?parentName) {
        if (countChildren(categories, parentName) >= MAX_SUB_CATEGORIES) {
          Runtime.trap("A category can have at most 6 sub-categories");
        };
      };
      case null {};
    };
    let key = keyFor(name, parent);
    switch (categories.get(key)) {
      case (?_) { Runtime.trap("Category already exists") };
      case null {};
    };
    let category : Types.Category = {
      name;
      parent;
      createdAt = Time.now();
    };
    categories.add(key, category);
    category;
  };

  // Resolves the storage key of an existing category named `name`. When
  // `parent` is given the lookup is scoped to that parent's direct
  // sub-categories; when it is `null` the name is resolved as a top-level
  // category, falling back to a unique sub-category name. A name shared by
  // sub-categories under different parents is ambiguous and is rejected, so the
  // exact chosen category is never guessed. Traps "Category not found" when no
  // category matches.
  func resolveKey(categories : Map.Map<Types.CategoryKey, Types.Category>, name : Text, parent : ?Text) : Types.CategoryKey {
    switch (parent) {
      case (?parentName) {
        let scopedKey = keyFor(name, ?parentName);
        switch (categories.get(scopedKey)) {
          case (?_) { scopedKey };
          case null { Runtime.trap("Category not found") };
        };
      };
      case null {
        // Top-level names are unique, so try the top-level key first.
        let topKey = keyFor(name, null);
        switch (categories.get(topKey)) {
          case (?_) { topKey };
          case null {
            // Otherwise resolve a sub-category by name. A name shared by
            // sub-categories under different parents is ambiguous; the caller
            // must supply the parent to choose exactly one.
            var found : ?Types.CategoryKey = null;
            var matches = 0;
            for ((candidateKey, category) in categories.entries()) {
              if (category.name == name) {
                found := ?candidateKey;
                matches += 1;
              };
            };
            if (matches > 1) {
              Runtime.trap("Category name is ambiguous; specify a parent");
            };
            switch (found) {
              case (?k) { k };
              case null { Runtime.trap("Category not found") };
            };
          };
        };
      };
    };
  };

  // Renames a category and/or changes its parent. `newName` must stay unique
  // among the target siblings. Rejects a missing category, a duplicate new name
  // among the target siblings, a missing parent, a parent that is itself a
  // sub-category, a category that is its own parent, and a move under a parent
  // that already has MAX_SUB_CATEGORIES direct sub-categories. Sub-categories
  // stay attached to their parent when only the name changes.
  //
  // `parent` scopes the target the same way `deleteCategory` does: when it is
  // given, the name is resolved among that parent's direct sub-categories; when
  // it is `null`, the name is resolved as a top-level category, falling back to
  // a unique sub-category name. The resolved category's own parent is the
  // source of truth for the new key, so a sub-category renamed with a `null`
  // parent stays under its real parent instead of being re-keyed as top-level.
  public func renameCategory(categories : Map.Map<Types.CategoryKey, Types.Category>, oldName : Text, newName : Text, parent : ?Text) : () {
    // Resolve the existing category. A category is identified by its name and
    // its current parent; callers pass the current parent context, or `null`
    // when the parent is unchanged.
    let oldKey = resolveKey(categories, oldName, parent);
    let existing = switch (categories.get(oldKey)) {
      case (?c) { c };
      case null { Runtime.trap("Category not found") };
    };
    // The category's stored parent is authoritative: a rename that omits the
    // parent keeps the category under its real parent.
    let effectiveParent = existing.parent;
    let newKey = keyFor(newName, effectiveParent);
    let nameChanged = existing.name != newName;
    // A pure rename keeps the same parent, so the cap is not re-checked.
    if (nameChanged) {
      switch (effectiveParent) {
        case (?parentName) {
          if (countChildren(categories, parentName) >= MAX_SUB_CATEGORIES) {
            Runtime.trap("A category can have at most 6 sub-categories");
          };
        };
        case null {};
      };
    };
    if (newKey != oldKey) {
      switch (categories.get(newKey)) {
        case (?_) { Runtime.trap("Category already exists") };
        case null {};
      };
    };
    let updated : Types.Category = {
      name = newName;
      parent = effectiveParent;
      createdAt = existing.createdAt;
    };
    if (newKey != oldKey) {
      categories.remove(oldKey);
    };
    categories.add(newKey, updated);
    // A renamed top-level category keeps its sub-categories attached: re-key
    // every child from the old parent name to the new one. A sub-category has
    // no children, so this is a no-op for a sub-category rename.
    if (effectiveParent == null and nameChanged) {
      let snapshot = categories.toArray();
      for ((key, category) in snapshot.values()) {
        switch (category.parent) {
          case (?p) {
            if (p == oldName) {
              categories.remove(key);
              categories.add(keyFor(category.name, ?newName), { category with parent = ?newName });
            };
          };
          case null {};
        };
      };
    };
  };

  // Deletes a category. `parent` scopes the target: when it is given, the name
  // is resolved among that parent's direct sub-categories; when it is `null`,
  // the name is resolved as a top-level category, falling back to a unique
  // sub-category name. A name shared by sub-categories under different parents
  // is ambiguous and is rejected, so the exact chosen category is never
  // guessed. Rejects deleting a parent category that still has sub-categories.
  // Deleting a sub-category leaves its parent intact.
  public func deleteCategory(categories : Map.Map<Types.CategoryKey, Types.Category>, name : Text, parent : ?Text) : () {
    let key = resolveKey(categories, name, parent);
    // Only a top-level category can hold sub-categories, so the child check
    // applies only when the resolved target is top-level.
    let (parentPart, _) = key;
    if (parentPart == "" and countChildren(categories, name) > 0) {
      Runtime.trap("Cannot delete a category that still has sub-categories");
    };
    categories.remove(key);
  };

  // Returns every category, each carrying its optional parent.
  public func listCategories(categories : Map.Map<Types.CategoryKey, Types.Category>) : [Types.Category] {
    categories.values().toArray();
  };

  // Returns a single category by name, or `null`. When `parent` is given the
  // lookup is scoped to that parent's direct sub-categories, so identically
  // named sub-categories under different parents are distinguishable; when
  // `parent` is `null` the lookup resolves a top-level category.
  public func getCategory(categories : Map.Map<Types.CategoryKey, Types.Category>, name : Text, parent : ?Text) : ?Types.Category {
    categories.get(keyFor(name, parent));
  };

  // ------------------------------------------------------------------
  // Tag domain
  //
  // Tags replace sub-categories. Each top-level category owns up to
  // MAX_TAGS_PER_CATEGORY tags, stored in a stable `TagStore` keyed by the
  // top-level category name. A tag has an app-wide unique `id` so renaming it
  // never orphans posts; a post references tags by id.
  // ------------------------------------------------------------------

  // True when `category` names an existing top-level category.
  func isTopLevelCategory(categories : Map.Map<Types.CategoryKey, Types.Category>, category : Text) : Bool {
    switch (categories.get(keyFor(category, null))) {
      case (?c) {
        switch (c.parent) {
          case null { true };
          case (?_) { false };
        };
      };
      case null { false };
    };
  };

  // The tags of `category`, or an empty list when it has none.
  func tagsOf(store : Types.TagStore, category : Text) : [Types.Tag] {
    store.get(category) ?? [];
  };

  // Alphabetizes tags case-insensitively by name.
  func sortTags(tags : [Types.Tag]) : [Types.Tag] {
    tags.sort(func (a, b) = Text.compare(a.name.toLower(), b.name.toLower()));
  };

  // The next app-wide unique tag id: one past the largest id in the store.
  func nextTagId(store : Types.TagStore) : Nat {
    var max = 0;
    for ((_category, tags) in store.entries()) {
      for (tag in tags.values()) {
        if (tag.id >= max) { max := tag.id + 1 };
      };
    };
    max;
  };

  // True when `name` (case-insensitive) is already used by a tag in `category`,
  // ignoring the tag with id `exceptId` (used by rename to allow keeping a name).
  func nameTaken(tags : [Types.Tag], name : Text, exceptId : ?Nat) : Bool {
    let lower = name.toLower();
    tags.any(func (t) {
      let isExcept = switch (exceptId) {
        case (?id) { t.id == id };
        case null { false };
      };
      not isExcept and t.name.toLower() == lower;
    });
  };

  // Validates a tag name and category for create/rename. Returns the trimmed
  // name on success, or the refusal reason.
  func validateTagInput(store : Types.TagStore, categories : Map.Map<Types.CategoryKey, Types.Category>, category : Text, name : Text, exceptId : ?Nat) : Result.Result<Text, Text> {
    if (not isTopLevelCategory(categories, category)) {
      return #err("Category not found");
    };
    let trimmed = name.trim(#char ' ');
    if (trimmed == "") {
      return #err("Tag name cannot be empty");
    };
    if (nameTaken(tagsOf(store, category), trimmed, exceptId)) {
      return #err("A tag with that name already exists in this category");
    };
    #ok(trimmed);
  };

  // Creates a tag under a top-level category. Refuses an empty name, a
  // duplicate name within the category (case-insensitive), a missing or
  // non-top-level category, and a category already at MAX_TAGS_PER_CATEGORY
  // (with exactly TAG_LIMIT_REASON).
  public func createTag(store : Types.TagStore, categories : Map.Map<Types.CategoryKey, Types.Category>, category : Text, name : Text) : Result.Result<Types.Tag, Text> {
    if (not isTopLevelCategory(categories, category)) {
      return #err("Category not found");
    };
    let existing = tagsOf(store, category);
    if (existing.size() >= Types.MAX_TAGS_PER_CATEGORY) {
      return #err(Types.TAG_LIMIT_REASON);
    };
    switch (validateTagInput(store, categories, category, name, null)) {
      case (#err(e)) { #err(e) };
      case (#ok(trimmed)) {
        let tag : Types.Tag = {
          id = nextTagId(store);
          name = trimmed;
          createdAt = Time.now();
        };
        store.add(category, existing.concat([tag]));
        #ok(tag);
      };
    };
  };

  // Renames a tag in place, keeping its id so posts keep the tag. Same
  // validation as create; the tag's own current name is not a duplicate.
  public func renameTag(store : Types.TagStore, categories : Map.Map<Types.CategoryKey, Types.Category>, category : Text, tagId : Nat, name : Text) : Result.Result<Types.Tag, Text> {
    let existing = tagsOf(store, category);
    let current = switch (existing.find(func (t) = t.id == tagId)) {
      case (?t) { t };
      case null { return #err("Tag not found") };
    };
    switch (validateTagInput(store, categories, category, name, ?tagId)) {
      case (#err(e)) { #err(e) };
      case (#ok(trimmed)) {
        let updated : Types.Tag = { current with name = trimmed };
        store.add(category, existing.map(func (t) = if (t.id == tagId) { updated } else { t }));
        #ok(updated);
      };
    };
  };

  // Deletes a tag. Posts that carried it keep their category and simply lose
  // that tag id (the caller prunes the id from posts).
  public func deleteTag(store : Types.TagStore, category : Text, tagId : Nat) : Result.Result<(), Text> {
    let existing = tagsOf(store, category);
    if (not existing.any(func (t) = t.id == tagId)) {
      return #err("Tag not found");
    };
    store.add(category, existing.filter(func (t) = t.id != tagId));
    #ok(());
  };

  // Returns a category's tags, alphabetized case-insensitively.
  public func listTags(store : Types.TagStore, category : Text) : [Types.Tag] {
    sortTags(tagsOf(store, category));
  };

  // Returns every category's tags as (category, tags) pairs, tags alphabetized.
  public func listAllTags(store : Types.TagStore) : [(Text, [Types.Tag])] {
    store.entries().map(func ((category, tags)) = (category, sortTags(tags))).toArray();
  };

  // Dedupes `tagIds` and rejects any id that does not belong to `category`.
  // Returns the deduped ids on success, or the refusal reason.
  public func validateTagIds(store : Types.TagStore, category : Text, tagIds : [Nat]) : Result.Result<[Nat], Text> {
    let available = tagsOf(store, category);
    var deduped : [Nat] = [];
    for (id in tagIds.values()) {
      if (not available.any(func (t) = t.id == id)) {
        return #err("Tag does not belong to this category");
      };
      if (not deduped.contains(id)) {
        deduped := deduped.concat([id]);
      };
    };
    #ok(deduped);
  };
};
