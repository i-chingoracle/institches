import Principal "mo:core/Principal";
import Map "mo:core/Map";
import Result "mo:core/Result";
import AccessControl "mo:caffeineai-authorization/access-control";
import Types "../types/profile";
import UserTypes "../types/users";
import ProfileLib "../lib/profile";
import AdminLib "../lib/admin";

mixin (
  accessControlState : AccessControl.AccessControlState,
  users : Map.Map<Principal, UserTypes.User>,
) {
  /// Saves the caller's profile (username + avatar) with validation.
  /// Anonymous callers receive #anonymous; empty or duplicate usernames are rejected.
  /// Saving a profile also registers the caller in access control (granting the
  /// #user role, or #admin for the hardcoded admin principal) so a profile-only
  /// user can post, comment, and vote without a separate registration call.
  public shared ({ caller }) func saveCallerProfile(update : Types.ProfileUpdate) : async Result.Result<(), Types.ProfileError> {
    if (caller.isAnonymous()) {
      return #err(#anonymous);
    };
    AdminLib.registerCaller(accessControlState, caller);
    ProfileLib.saveProfile(users, caller, update)
  };
};
