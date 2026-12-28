import Types "../types/common";

module {
  public type Settings = {
    siteName : Text;
    defaultSort : Types.SortMode;
    maxPostLength : Nat;
  };
};
