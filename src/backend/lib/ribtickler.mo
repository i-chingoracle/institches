import List "mo:core/List";
import Time "mo:core/Time";
import Storage "mo:caffeineai-object-storage/Storage";
import Types "../types/ribtickler";

module {
  public func addRibTickler(ribticklers : List.List<Types.RibTickler>, id : Nat, image : Storage.ExternalBlob) : Types.RibTickler {
    let ribtickler : Types.RibTickler = {
      id;
      image;
      createdAt = Time.now();
    };
    ribticklers.add(ribtickler);
    ribtickler;
  };

  public func deleteRibTickler(ribticklers : List.List<Types.RibTickler>, id : Nat) : () {
    let snapshot = ribticklers.toArray();
    ribticklers.clear();
    for (ribtickler in snapshot.values()) {
      if (ribtickler.id != id) {
        ribticklers.add(ribtickler);
      };
    };
  };

  // Returns all Rib Ticklers ordered by createdAt, newest to oldest, so the
  // user-facing page can show one cartoon at a time with forward/back nav.
  public func getRibTicklers(ribticklers : List.List<Types.RibTickler>) : [Types.RibTickler] {
    let all = ribticklers.toArray();
    all.sort(func (a, b) =
      if (a.createdAt > b.createdAt) { #less }
      else if (a.createdAt < b.createdAt) { #greater }
      else { #equal }
    );
  };
};
