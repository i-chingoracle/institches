import Principal "mo:core/Principal";
import Map "mo:core/Map";
import List "mo:core/List";
import Runtime "mo:core/Runtime";
import Result "mo:core/Result";
import Storage "mo:caffeineai-object-storage/Storage";
import AccessControl "mo:caffeineai-authorization/access-control";
import UserTypes "../types/users";
import PostTypes "../types/posts";
import CategoryTypes "../types/categories";
import RibTicklerTypes "../types/ribtickler";
import SettingsTypes "../types/settings";
import ContributorTypes "../types/contributors";
import RibTicklerLib "../lib/ribtickler";
import SettingsLib "../lib/settings";
import AdminLib "../lib/admin";
import PostLib "../lib/posts";
import CategoriesLib "../lib/categories";
import UsersLib "../lib/users";

mixin (
  accessControlState : AccessControl.AccessControlState,
  adminResetUsed : { var value : Bool },
  adminClaimUsed : { var value : Bool },
  users : Map.Map<Principal, UserTypes.User>,
  posts : Map.Map<Nat, PostTypes.Post>,
  comments : Map.Map<Nat, PostTypes.Comment>,
  postVotes : Map.Map<(Nat, Principal), Int>,
  commentVotes : Map.Map<(Nat, Principal), Int>,
  categories : Map.Map<CategoryTypes.CategoryKey, CategoryTypes.Category>,
  tagStore : CategoryTypes.TagStore,
  ribticklers : List.List<RibTicklerTypes.RibTickler>,
  settings : { var value : SettingsTypes.Settings },
  nextRibTicklerId : { var next : Nat },
  contributors : Map.Map<Principal, ContributorTypes.Contributor>,
) {
  func requireAdmin(caller : Principal) {
    if (not AdminLib.isCallerAdmin(accessControlState, contributors, caller)) {
      Runtime.trap("Unauthorized: admin only");
    };
  };

  // Rewrites the `category` reference on every post that used `oldName` to
  // `newName`. Used by rename (to the new name) and delete (to the empty
  // string).
  func rewritePostCategory(posts : Map.Map<Nat, PostTypes.Post>, oldName : Text, newName : Text) {
    let snapshot = posts.toArray();
    for ((id, post) in snapshot.values()) {
      if (post.category == oldName) {
        posts.add(id, { post with category = newName });
      };
    };
  };

  public shared ({ caller }) func registerCaller() : async () {
    AdminLib.registerCaller(accessControlState, caller);
  };

  public query ({ caller }) func listAllPosts() : async [PostTypes.Post] {
    requireAdmin(caller);
    posts.values().toArray();
  };

  public shared ({ caller }) func deletePost(id : Nat) : async () {
    requireAdmin(caller);
    switch (posts.get(id)) {
      case (?post) {
        if (not AdminLib.canModerateContent(accessControlState, contributors, caller, post.author)) {
          Runtime.trap("Cannot delete content authored by an admin: contributors cannot moderate admin content.");
        };
      };
      case null {};
    };
    PostLib.deletePost(posts, postVotes, commentVotes, comments, users, id);
  };

  public query ({ caller }) func listAllComments() : async [PostTypes.Comment] {
    requireAdmin(caller);
    comments.values().toArray();
  };

  public shared ({ caller }) func deleteComment(id : Nat) : async () {
    requireAdmin(caller);
    switch (comments.get(id)) {
      case (?comment) {
        if (not AdminLib.canModerateContent(accessControlState, contributors, caller, comment.author)) {
          Runtime.trap("Cannot delete content authored by an admin: contributors cannot moderate admin content.");
        };
      };
      case null {};
    };
    PostLib.deleteComment(comments, commentVotes, users, id);
  };

  // Creates a top-level category. Sub-categories are retired in favour of
  // tags, so a non-null `parent` is refused. The signature is kept so existing
  // callers still compile.
  public shared ({ caller }) func createCategory(name : Text, parent : ?Text) : async () {
    requireAdmin(caller);
    switch (parent) {
      case (?_) { Runtime.trap("Sub-categories are no longer supported; use tags instead") };
      case null {};
    };
    ignore CategoriesLib.createCategory(categories, name, null);
  };

  // Renames a category and/or changes its parent. `newName` must stay unique
  // among the target siblings. Also updates the `category` reference on every
  // post that used the old name. Sub-categories stay attached to their parent
  // when only the name changes.
  public shared ({ caller }) func renameCategory(oldName : Text, newName : Text, parent : ?Text) : async () {
    requireAdmin(caller);
    CategoriesLib.renameCategory(categories, oldName, newName, parent);
    if (oldName != newName) {
      rewritePostCategory(posts, oldName, newName);
    };
  };

  // Deletes a category. `parent` scopes the target so the exact chosen
  // category is removed: when it is given, the name is resolved among that
  // parent's direct sub-categories; when it is `null`, the name is resolved as
  // a top-level category, falling back to a unique sub-category name. Rejects
  // deleting a parent category that still has sub-categories. Deleting a
  // sub-category leaves its parent intact. Also clears the `category` reference
  // on every post that used it.
  public shared ({ caller }) func deleteCategory(name : Text, parent : ?Text) : async () {
    requireAdmin(caller);
    CategoriesLib.deleteCategory(categories, name, parent);
    rewritePostCategory(posts, name, "");
  };

  // Removes `tagId` from every post that carried it. The post keeps its
  // category; it simply loses that tag.
  func pruneTagFromPosts(tagId : Nat) {
    let snapshot = posts.toArray();
    for ((id, post) in snapshot.values()) {
      if (post.tagIds.contains(tagId)) {
        posts.add(id, { post with tagIds = post.tagIds.filter(func (t) = t != tagId) });
      };
    };
  };

  // Creates a tag under a top-level category. Refused with the reason text when
  // the category is missing, the name is empty or duplicated, or the category
  // already holds MAX_TAGS_PER_CATEGORY tags.
  public shared ({ caller }) func createTag(category : Text, name : Text) : async Result.Result<CategoryTypes.Tag, Text> {
    requireAdmin(caller);
    CategoriesLib.createTag(tagStore, categories, category, name);
  };

  // Renames a tag in place, keeping its id so posts keep the tag.
  public shared ({ caller }) func renameTag(category : Text, tagId : Nat, name : Text) : async Result.Result<CategoryTypes.Tag, Text> {
    requireAdmin(caller);
    CategoriesLib.renameTag(tagStore, categories, category, tagId, name);
  };

  // Deletes a tag. Posts that carried it lose that tag id and stay in their
  // category.
  public shared ({ caller }) func deleteTag(category : Text, tagId : Nat) : async Result.Result<(), Text> {
    requireAdmin(caller);
    switch (CategoriesLib.deleteTag(tagStore, category, tagId)) {
      case (#ok(())) {
        pruneTagFromPosts(tagId);
        #ok(());
      };
      case (#err(e)) { #err(e) };
    };
  };

  public query ({ caller }) func listUsers() : async [UserTypes.User] {
    requireAdmin(caller);
    UsersLib.listUsers(users);
  };

  public shared ({ caller }) func suspendUser(principal : Principal) : async () {
    requireAdmin(caller);
    UsersLib.setStatus(users, principal, #suspended);
  };

  public shared ({ caller }) func banUser(principal : Principal) : async () {
    requireAdmin(caller);
    if (not AdminLib.canBanTarget(accessControlState, contributors, caller, principal)) {
      Runtime.trap("Cannot ban an admin: contributors cannot ban users with admin access.");
    };
    UsersLib.setStatus(users, principal, #banned);
  };

  public shared ({ caller }) func reactivateUser(principal : Principal) : async () {
    requireAdmin(caller);
    UsersLib.setStatus(users, principal, #active);
  };

  public shared ({ caller }) func addRibTickler(image : Storage.ExternalBlob) : async Nat {
    requireAdmin(caller);
    let id = nextRibTicklerId.next;
    nextRibTicklerId.next := id + 1;
    ignore RibTicklerLib.addRibTickler(ribticklers, id, image);
    id;
  };

  public query ({ caller }) func listRibTicklers() : async [RibTicklerTypes.RibTickler] {
    requireAdmin(caller);
    RibTicklerLib.getRibTicklers(ribticklers);
  };

  public shared ({ caller }) func deleteRibTickler(id : Nat) : async () {
    requireAdmin(caller);
    RibTicklerLib.deleteRibTickler(ribticklers, id);
  };

  public shared ({ caller }) func updateSettings(newSettings : SettingsTypes.Settings) : async () {
    requireAdmin(caller);
    settings.value := SettingsLib.updateSettings(settings.value, newSettings);
  };

  public shared ({ caller }) func resetAdminAssignment() : async () {
    if (not AdminLib.isAdminPrincipal(caller)) {
      Runtime.trap("Unauthorized: admin only");
    };
    ignore AdminLib.resetAdminAssignment(accessControlState, adminResetUsed);
  };

  public shared ({ caller }) func claimAdmin() : async () {
    if (caller.isAnonymous()) {
      Runtime.trap("Unauthorized: sign-in required");
    };
    ignore AdminLib.claimAdmin(accessControlState, adminClaimUsed, contributors, caller);
  };

  public query func isAdminClaimUsed() : async Bool {
    adminClaimUsed.value;
  };
};
