import Principal "mo:core/Principal";
import Map "mo:core/Map";
import Runtime "mo:core/Runtime";
import AccessControl "mo:caffeineai-authorization/access-control";
import Types "../types/posts";
import CategoryTypes "../types/categories";
import UserTypes "../types/users";
import SettingsTypes "../types/settings";
import ContributorTypes "../types/contributors";
import PostLib "../lib/posts";

// The draft endpoints are a thin author-scoped surface over the unified post
// create/update path in `lib/posts.mo`. Drafts are posts with status #draft in
// the same `posts` map; there is no separate draft store or draft-only logic.
mixin (
  accessControlState : AccessControl.AccessControlState,
  users : Map.Map<Principal, UserTypes.User>,
  posts : Map.Map<Nat, Types.Post>,
  tagStore : CategoryTypes.TagStore,
  nextPostId : { var next : Nat },
  settings : { var value : SettingsTypes.Settings },
  contributors : Map.Map<Principal, ContributorTypes.Contributor>,
) {
  func isRestrictedDraftUser(principal : Principal) : Bool {
    switch (users.get(principal)) {
      case (?u) { u.status == #suspended or u.status == #banned };
      case null { false };
    };
  };

  func requireDraftUser(caller : Principal, action : Text) {
    if (not AccessControl.hasPermission(accessControlState, caller, #user)) {
      Runtime.trap("Unauthorized");
    };
    if (isRestrictedDraftUser(caller)) {
      Runtime.trap("Suspended or banned users cannot " # action);
    };
  };

  public shared ({ caller }) func saveDraft(input : Types.DraftInput) : async Nat {
    requireDraftUser(caller, "save drafts");
    let id = nextPostId.next;
    nextPostId.next += 1;
    let _ = PostLib.saveDraft(posts, tagStore, id, caller, input, settings.value.maxPostLength);
    id
  };

  public shared ({ caller }) func updateDraft(id : Nat, input : Types.DraftInput) : async Types.Post {
    requireDraftUser(caller, "edit drafts");
    PostLib.updateDraft(posts, tagStore, accessControlState, contributors, id, caller, input, settings.value.maxPostLength)
  };

  public shared ({ caller }) func publishDraft(id : Nat) : async Types.Post {
    requireDraftUser(caller, "publish drafts");
    PostLib.publishDraft(posts, tagStore, accessControlState, contributors, id, caller, settings.value.maxPostLength)
  };

  public shared ({ caller }) func deleteOwnDraft(id : Nat) : async () {
    requireDraftUser(caller, "delete drafts");
    PostLib.deleteOwnDraft(posts, id, caller)
  };

  public query ({ caller }) func getMyDrafts() : async [Types.Post] {
    PostLib.listDraftsByAuthor(posts, caller)
  };
};
