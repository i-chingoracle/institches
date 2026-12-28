import Storage "mo:caffeineai-object-storage/Storage";

module {
  public type RibTickler = {
    id : Nat;
    image : Storage.ExternalBlob;
    createdAt : Int;
  };
};
