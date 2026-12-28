import List "mo:core/List";
import Types "../types/ribtickler";
import RibTicklerLib "../lib/ribtickler";

mixin (ribticklers : List.List<Types.RibTickler>) {
  // Returns all Rib Ticklers ordered by createdAt, newest to oldest. The
  // frontend shows one at a time and navigates with forward/back controls.
  public query func getRibTicklers() : async [Types.RibTickler] {
    RibTicklerLib.getRibTicklers(ribticklers);
  };
};
