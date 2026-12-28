import Principal "mo:core/Principal";
import Map "mo:core/Map";
import AccessControl "mo:caffeineai-authorization/access-control";
import Types "../types/posts";
import ContributorTypes "../types/contributors";
import PostLib "../lib/posts";

// Deprecated shim. The draft implementation lives in `lib/posts.mo` as part of
// the single post create/update path; this module only re-exports it so no
// separate draft-only implementation exists.
module {
  public func saveDraft(
    posts : Map.Map<Nat, Types.Post>,
    id : Nat,
    author : Principal,
    input : Types.DraftInput,
    maxPostLength : Nat,
  ) : Types.Post {
    PostLib.saveDraft(posts, id, author, input, maxPostLength)
  };

  public func updateDraft(
    posts : Map.Map<Nat, Types.Post>,
    accessControlState : AccessControl.AccessControlState,
    contributors : Map.Map<Principal, ContributorTypes.Contributor>,
    id : Nat,
    author : Principal,
    input : Types.DraftInput,
    maxPostLength : Nat,
  ) : Types.Post {
    PostLib.updateDraft(posts, accessControlState, contributors, id, author, input, maxPostLength)
  };

  public func publishDraft(
    posts : Map.Map<Nat, Types.Post>,
    accessControlState : AccessControl.AccessControlState,
    contributors : Map.Map<Principal, ContributorTypes.Contributor>,
    id : Nat,
    author : Principal,
    maxPostLength : Nat,
  ) : Types.Post {
    PostLib.publishDraft(posts, accessControlState, contributors, id, author, maxPostLength)
  };

  public func deleteOwnDraft(
    posts : Map.Map<Nat, Types.Post>,
    id : Nat,
    author : Principal,
  ) : () {
    PostLib.deleteOwnDraft(posts, id, author)
  };

  public func listDraftsByAuthor(
    posts : Map.Map<Nat, Types.Post>,
    author : Principal,
  ) : [Types.Post] {
    PostLib.listDraftsByAuthor(posts, author)
  };
};
