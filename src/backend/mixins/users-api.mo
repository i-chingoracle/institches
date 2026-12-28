import Principal "mo:core/Principal";
import Map "mo:core/Map";
import AccessControl "mo:caffeineai-authorization/access-control";
import Types "../types/users";
import UserLib "../lib/users";
import ProfileLib "../lib/profile";
import AdminLib "../lib/admin";

mixin (
  accessControlState : AccessControl.AccessControlState,
  users : Map.Map<Principal, Types.User>,
) {
  public query ({ caller }) func getCallerUserProfile() : async ?Types.User {
    if (caller.isAnonymous()) { return null };
    UserLib.getUser(users, caller)
  };

  public shared ({ caller }) func saveCallerUserProfile(profile : Types.UserProfile) : async () {
    ignore profile;
    if (caller.isAnonymous()) { return };
    // Auto-registration path. Registering the caller in access control here
    // keeps the shared auth gate (hasPermission -> getUserRole) in sync with
    // the User record, so a registered user can use gated methods (addComment,
    // vote, createPost) without a separate _initialize_access_control call.
    // Idempotent. The profile is then created with a default name ONLY when the
    // caller has no existing profile — it never overwrites a custom name or
    // avatar the user already saved, so it cannot race a pending custom-name
    // save. Validated custom saves go through saveCallerProfile.
    // The role granted is #admin for the hardcoded admin principal and #user for
    // every other caller (never "first caller becomes admin").
    AdminLib.registerCaller(accessControlState, caller);
    ProfileLib.autoRegister(users, caller);
  };

  public query func getUserProfile(user : Principal) : async ?Types.User {
    UserLib.getUser(users, user)
  };

  public query func getUserByUsername(username : Text) : async ?Types.User {
    UserLib.getUserByUsername(users, username)
  };
};
