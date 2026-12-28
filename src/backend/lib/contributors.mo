import Principal "mo:core/Principal";
import Map "mo:core/Map";
import List "mo:core/List";
import Time "mo:core/Time";
import AccessControl "mo:caffeineai-authorization/access-control";
import ContributorTypes "../types/contributors";
import AdminLib "./admin";

// Contributors domain logic.
//
// The contributor list is a Map<Principal, Contributor> in stable state. A
// contributor holds full admin access identical to the canonical admin: every
// admin gate (AdminLib.isCallerAdmin) and the public isCallerAdmin query (which
// resolves through the role map) must both accept a listed contributor. This
// module owns the list and keeps the role map in sync on every add/remove.
module {
  // Answers whether a principal is a listed contributor.
  public func isContributor(contributors : Map.Map<Principal, ContributorTypes.Contributor>, caller : Principal) : Bool {
    contributors.containsKey(caller);
  };

  // Lists the current contributors, newest-added first.
  public func listContributors(contributors : Map.Map<Principal, ContributorTypes.Contributor>) : [ContributorTypes.Contributor] {
    let all = contributors.values().toArray();
    all.sort(
      func(a, b) {
        if (a.addedAt > b.addedAt) { #less }
        else if (a.addedAt < b.addedAt) { #greater }
        else { #equal };
      }
    );
  };

  // Adds a contributor by principal text. Refuses an invalid principal text, an
  // already-listed contributor, and a third contributor when the cap is reached
  // (with a human-readable reason naming the cap). On success the contributor is
  // written to the list AND granted #admin in the role map, so both the admin
  // gate and the public isCallerAdmin query accept it. Returns the updated list.
  public func addContributor(
    contributors : Map.Map<Principal, ContributorTypes.Contributor>,
    state : AccessControl.AccessControlState,
    principalText : Text,
  ) : ContributorTypes.ContributorResult {
    let principal = switch (parsePrincipal(principalText)) {
      case (?p) { p };
      case null {
        return #err(#invalidPrincipal("That is not a valid principal ID. Paste the full principal ID of the person you want to add."));
      };
    };
    if (contributors.containsKey(principal)) {
      return #err(#alreadyContributor(principal));
    };
    if (contributors.size() >= ContributorTypes.MAX_CONTRIBUTORS) {
      return #err(#capReached({
        max = ContributorTypes.MAX_CONTRIBUTORS;
        reason = "At most " # ContributorTypes.MAX_CONTRIBUTORS.toText() # " contributors are allowed. Remove one before adding another.";
      }));
    };
    contributors.add(principal, { principal; addedAt = Time.now() });
    state.userRoles.add(principal, #admin);
    #ok(listContributors(contributors));
  };

  // Removes a contributor by principal text. Refuses an invalid principal text
  // and a principal that is not currently a contributor. On success the
  // contributor is removed from the list AND its #admin role is revoked in the
  // role map (unless it is a canonical admin principal, whose #admin entry is
  // preserved). Returns the updated list.
  public func removeContributor(
    contributors : Map.Map<Principal, ContributorTypes.Contributor>,
    state : AccessControl.AccessControlState,
    principalText : Text,
  ) : ContributorTypes.ContributorResult {
    let principal = switch (parsePrincipal(principalText)) {
      case (?p) { p };
      case null {
        return #err(#invalidPrincipal("That is not a valid principal ID. Paste the full principal ID of the contributor you want to remove."));
      };
    };
    if (not contributors.containsKey(principal)) {
      return #err(#notContributor(principal));
    };
    contributors.remove(principal);
    // A canonical admin principal keeps its #admin entry; only a plain
    // contributor loses the role it was granted when it was added.
    if (not AdminLib.isAdminPrincipal(principal)) {
      state.userRoles.remove(principal);
    };
    #ok(listContributors(contributors));
  };

  // Re-syncs the role map from the contributor list: grants #admin to every
  // listed contributor and revokes #admin from any principal that holds it but
  // is neither a canonical admin nor a listed contributor. Used by the backup
  // restore commit branch after the contributor list is replaced.
  public func syncRoleMap(
    contributors : Map.Map<Principal, ContributorTypes.Contributor>,
    state : AccessControl.AccessControlState,
  ) {
    // Grant #admin to every listed contributor.
    for (c in contributors.values()) {
      state.userRoles.add(c.principal, #admin);
    };
    // Revoke #admin from any principal that is neither a canonical admin nor a
    // listed contributor. Collect the stale principals first, then remove, so
    // the map is not mutated while it is being iterated.
    let stale = List.empty<Principal>();
    for ((p, role) in state.userRoles.entries()) {
      if (role == #admin and not AdminLib.isAdminPrincipal(p) and not contributors.containsKey(p)) {
        stale.add(p);
      };
    };
    for (p in stale.values()) {
      state.userRoles.remove(p);
    };
  };

  // Parses a principal text form without trapping. `Principal.fromText` traps
  // on malformed input and a trap cannot be caught, so the text is validated
  // against the base32 alphabet and length bounds first; only a plausible
  // principal reaches `fromText`.
  func parsePrincipal(s : Text) : ?Principal {
    let chars = s.toArray();
    let n = chars.size();
    if (n == 0 or n > 63) { return null };
    var i = 0;
    while (i < n) {
      let ch = chars[i];
      if (ch == '-') {
        // Group separator: must not be first, last, or doubled.
        if (i == 0 or i + 1 >= n or chars[i + 1] == '-') { return null };
      } else if (not isBase32(ch)) {
        return null;
      };
      i += 1;
    };
    ?Principal.fromText(s);
  };

  func isBase32(ch : Char) : Bool {
    let code = ch.toNat32();
    (code >= 97 and code <= 122) or (code >= 50 and code <= 55);
  };
};
