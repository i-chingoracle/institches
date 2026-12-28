import Types "../types/settings";
import SettingsLib "../lib/settings";

mixin (settings : { var value : Types.Settings }) {
  public query func getSettings() : async Types.Settings {
    SettingsLib.getSettings(settings.value);
  };
};
