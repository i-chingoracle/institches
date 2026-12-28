import Principal "mo:core/Principal";
import List "mo:core/List";
import Map "mo:core/Map";
import Runtime "mo:core/Runtime";
import AccessControl "mo:caffeineai-authorization/access-control";
import AboutTypes "../types/about";
import ContributorTypes "../types/contributors";
import AboutLib "../lib/about";
import AdminLib "../lib/admin";

// About page API.
//
// `getAboutDocument` is a public query: anyone, signed in or not, may read the
// About page. `saveAboutDocument` is admin-only: a non-admin caller is refused
// with a trap, mirroring requireBackupAdmin in mixins/backup-api.mo.
mixin (
  accessControlState : AccessControl.AccessControlState,
  aboutDocument : { var value : List.List<AboutTypes.AboutNode> },
  contributors : Map.Map<Principal, ContributorTypes.Contributor>,
) {
  // Admin gate. Mirrors backup-api.mo's requireBackupAdmin: AdminLib.isCallerAdmin
  // accepts a canonical admin principal directly and any caller holding #admin
  // in the role map, and widens access to no one else.
  func requireAboutAdmin(caller : Principal) {
    if (not AdminLib.isCallerAdmin(accessControlState, contributors, caller)) {
      Runtime.trap("Unauthorized: admin only");
    };
  };

  // Public read of the ordered About document. No caller gate: signed-in and
  // signed-out visitors alike may read the page.
  public query func getAboutDocument() : async AboutTypes.AboutDocument {
    AboutLib.getDocument(aboutDocument);
  };

  // Admin-only atomic replacement of the whole document. Returns the specific
  // rejection reason on an invalid save; the stored document is unchanged in
  // that case.
  public shared ({ caller }) func saveAboutDocument(nodes : AboutTypes.AboutDocument) : async AboutTypes.AboutSaveResult {
    requireAboutAdmin(caller);
    AboutLib.replaceDocument(aboutDocument, nodes);
  };
};
