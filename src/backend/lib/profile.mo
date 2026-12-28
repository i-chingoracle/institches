import Principal "mo:core/Principal";
import Map "mo:core/Map";
import Nat "mo:core/Nat";
import Result "mo:core/Result";
import Types "../types/profile";
import UserTypes "../types/users";
import UserLib "../lib/users";

module {
  /// Validates a username for the caller: rejects empty and duplicate names.
  public func validateUsername(users : Map.Map<Principal, UserTypes.User>, caller : Principal, username : Text) : Result.Result<(), Types.ProfileError> {
    let trimmed = username.trim(#char ' ');
    if (trimmed == "") {
      return #err(#emptyUsername);
    };
    switch (UserLib.getUserByUsername(users, trimmed)) {
      case (?existing) {
        if (existing.id != caller) {
          return #err(#usernameTaken);
        };
      };
      case null {};
    };
    #ok(())
  };

  /// The maximum length of a Profile Description, in characters.
  public let MAX_DESCRIPTION_CHARS : Nat = 500;

  /// Validated upsert of the caller's profile (create when absent, update when present).
  /// This is the single source of truth for caller profile writes.
  public func saveProfile(users : Map.Map<Principal, UserTypes.User>, caller : Principal, update : Types.ProfileUpdate) : Result.Result<(), Types.ProfileError> {
    let username = update.username.trim(#char ' ');
    switch (validateUsername(users, caller, username)) {
      case (#err e) { return #err(e) };
      case (#ok _) {};
    };
    // The description is plain text with line breaks preserved; it is not
    // trimmed or truncated. An absent value means empty. Over the cap is
    // refused with a distinct error rather than silently truncated.
    let description = update.description ?? "";
    if (description.size() > MAX_DESCRIPTION_CHARS) {
      return #err(#descriptionTooLong);
    };
    let profile : UserTypes.UserProfile = {
      username;
      avatar = update.avatar;
      description = ?description;
    };
    switch (UserLib.getUser(users, caller)) {
      case (?_) { UserLib.updateProfile(users, caller, profile) };
      case null { ignore UserLib.createUser(users, caller, profile) };
    };
    #ok(())
  };

  /// Generates a collision-safe default username from the caller's principal.
  /// The base is `stitcher_<principal>`, which is unique per principal; if a
  /// user has manually taken that exact name, a numeric suffix is appended so
  /// two users sharing a segment prefix still get distinct names.
  public func generateDefaultUsername(users : Map.Map<Principal, UserTypes.User>, caller : Principal) : Text {
    let base = "stitcher_" # caller.toText();
    var candidate = base;
    var n = 0;
    while (UserLib.getUserByUsername(users, candidate) != null) {
      n += 1;
      candidate := base # "_" # n.toText();
    };
    candidate
  };

  /// Auto-registers the caller with a default profile ONLY when they have no
  /// existing profile. Never overwrites a custom name or avatar the user has
  /// already saved, so it cannot race a pending custom-name save.
  public func autoRegister(users : Map.Map<Principal, UserTypes.User>, caller : Principal) : () {
    switch (UserLib.getUser(users, caller)) {
      case (?_) {};
      case null {
        let username = generateDefaultUsername(users, caller);
        ignore UserLib.createUser(users, caller, { username; avatar = null; description = null });
      };
    };
  };
};
