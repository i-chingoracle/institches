import Principal "mo:core/Principal";
import Map "mo:core/Map";
import Time "mo:core/Time";
import Types "../types/users";

module {
  public func createUser(users : Map.Map<Principal, Types.User>, id : Principal, profile : Types.UserProfile) : Types.User {
    let user : Types.User = {
      id;
      username = profile.username;
      avatar = profile.avatar;
      joinDate = Time.now();
      klout = 0;
      status = #active;
      description = profile.description ?? "";
    };
    users.add(id, user);
    user
  };

  public func getUser(users : Map.Map<Principal, Types.User>, id : Principal) : ?Types.User {
    users.get(id)
  };

  public func getUserByUsername(users : Map.Map<Principal, Types.User>, username : Text) : ?Types.User {
    users.values().find(func u = u.username == username)
  };

  public func listUsers(users : Map.Map<Principal, Types.User>) : [Types.User] {
    users.values().toArray()
  };

  public func updateProfile(users : Map.Map<Principal, Types.User>, id : Principal, profile : Types.UserProfile) : () {
    switch (users.get(id)) {
      case (?user) {
        let updated : Types.User = {
          id = user.id;
          username = profile.username;
          avatar = profile.avatar;
          joinDate = user.joinDate;
          klout = user.klout;
          status = user.status;
          description = profile.description ?? "";
        };
        users.add(id, updated);
      };
      case null {};
    };
  };

  public func setStatus(users : Map.Map<Principal, Types.User>, id : Principal, status : Types.UserStatus) : () {
    switch (users.get(id)) {
      case (?user) {
        let updated : Types.User = {
          id = user.id;
          username = user.username;
          avatar = user.avatar;
          joinDate = user.joinDate;
          klout = user.klout;
          status;
          description = user.description;
        };
        users.add(id, updated);
      };
      case null {};
    };
  };

  public func adjustKlout(users : Map.Map<Principal, Types.User>, id : Principal, delta : Int) : () {
    switch (users.get(id)) {
      case (?user) {
        let updated : Types.User = {
          id = user.id;
          username = user.username;
          avatar = user.avatar;
          joinDate = user.joinDate;
          klout = user.klout + delta;
          status = user.status;
          description = user.description;
        };
        users.add(id, updated);
      };
      case null {};
    };
  };
};
