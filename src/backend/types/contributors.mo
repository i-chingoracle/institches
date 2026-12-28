import Principal "mo:core/Principal";

// Contributors domain types.
//
// A contributor is a principal that has full admin access, identical to the
// canonical admin, across every admin area. The canonical admin manages the
// list; at most MAX_CONTRIBUTORS contributors may hold access at any time.
// Contributors are identified by principal ID (entered by an admin as text).
//
// The contributor list lives in stable canister state (a Map keyed by the
// contributor principal) so it survives upgrades, and it is carried through the
// existing admin backup export and restore.
module {
  // The hard cap on contributors at any one time. Adding a third is refused.
  public let MAX_CONTRIBUTORS : Nat = 2;

  // One contributor entry. The principal is the map key; the record carries the
  // same principal plus the time it was added, so the admin tab can list and
  // order contributors without a separate index.
  public type Contributor = {
    principal : Principal;
    addedAt : Int;
  };

  // The specific reason a contributor mutation was refused. The frontend shows
  // the matching message; a generic error is never returned.
  public type ContributorError = {
    // The caller is not the canonical admin (add/remove are canonical-only).
    #notCanonicalAdmin;
    // The supplied principal text is not a valid principal.
    #invalidPrincipal : Text;
    // The principal is already a contributor.
    #alreadyContributor : Principal;
    // The cap is reached; `reason` is a human-readable message naming the cap.
    #capReached : { max : Nat; reason : Text };
    // The principal is not currently a contributor (nothing to remove).
    #notContributor : Principal;
  };

  // The result of adding or removing a contributor.
  public type ContributorResult = {
    #ok : [Contributor];
    #err : ContributorError;
  };
};
