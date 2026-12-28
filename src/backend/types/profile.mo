import UserTypes "../types/users";

module {
  /// Error returned by validated profile saves.
  public type ProfileError = {
    #emptyUsername;
    #usernameTaken;
    #anonymous;
    // The Profile Description exceeds the 500-character cap.
    #descriptionTooLong;
  };

  /// Profile update payload: username plus avatar blob reference.
  /// Aliases users.UserProfile so the avatar stays typed as ?Storage.ExternalBlob.
  public type ProfileUpdate = UserTypes.UserProfile;
};