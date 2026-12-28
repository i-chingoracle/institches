import Principal "mo:core/Principal";
import Map "mo:core/Map";
import Runtime "mo:core/Runtime";
import AccessControl "mo:caffeineai-authorization/access-control";
import ContributorTypes "../types/contributors";
import ContributorsLib "../lib/contributors";
import AdminLib "../lib/admin";

// Contributors admin API.
//
// Gate semantics:
//   - listContributors is available to ANY admin (canonical admin OR a listed
//     contributor), so the Contributors tab renders for every admin.
//   - addContributor / removeContributor are MANAGER-ONLY: a canonical admin
//     principal OR a role-map #admin holder that is NOT merely a listed
//     contributor (AdminLib.isCanonicalOrRoleAdmin). A listed contributor is
//     refused, so a contributor cannot manage the list.
mixin (
  accessControlState : AccessControl.AccessControlState,
  contributors : Map.Map<Principal, ContributorTypes.Contributor>,
) {
  // Lists the current contributors. Any admin (canonical or contributor) may
  // call it; a non-admin traps with "Unauthorized: admin only".
  public query ({ caller }) func listContributors() : async [ContributorTypes.Contributor] {
    if (not AdminLib.isCallerAdmin(accessControlState, contributors, caller)) {
      Runtime.trap("Unauthorized: admin only");
    };
    ContributorsLib.listContributors(contributors);
  };

  // Adds a contributor by principal text. Manager-only (canonical admin or a
  // role-map #admin that is not merely a listed contributor); any other caller,
  // including a listed contributor, traps with "Unauthorized: admin only".
  // Returns the updated list, or a specific ContributorError (invalid principal,
  // already a contributor, or the cap reached with a human-readable reason).
  public shared ({ caller }) func addContributor(principalText : Text) : async ContributorTypes.ContributorResult {
    if (not AdminLib.isCanonicalOrRoleAdmin(accessControlState, contributors, caller)) {
      Runtime.trap("Unauthorized: admin only");
    };
    ContributorsLib.addContributor(contributors, accessControlState, principalText);
  };

  // Removes a contributor by principal text. Manager-only (canonical admin or a
  // role-map #admin that is not merely a listed contributor); any other caller,
  // including a listed contributor, traps with "Unauthorized: admin only".
  // Returns the updated list, or a specific ContributorError (invalid principal,
  // or not a contributor).
  public shared ({ caller }) func removeContributor(principalText : Text) : async ContributorTypes.ContributorResult {
    if (not AdminLib.isCanonicalOrRoleAdmin(accessControlState, contributors, caller)) {
      Runtime.trap("Unauthorized: admin only");
    };
    ContributorsLib.removeContributor(contributors, accessControlState, principalText);
  };
};
