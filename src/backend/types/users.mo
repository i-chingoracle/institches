import Principal "mo:core/Principal";
import Storage "mo:caffeineai-object-storage/Storage";

module {
  public type UserStatus = { #active; #suspended; #banned };

  public type User = {
    id : Principal;
    username : Text;
    avatar : ?Storage.ExternalBlob;
    joinDate : Int;
    klout : Int;
    status : UserStatus;
    // Optional Profile Description: plain text (line breaks preserved), capped
    // at 500 characters on the owner-only save path. Empty means no description.
    description : Text;
  };

  public type UserProfile = {
    username : Text;
    avatar : ?Storage.ExternalBlob;
    // Optional Profile Description; `null` (or absent) means empty.
    description : ?Text;
  };
};
