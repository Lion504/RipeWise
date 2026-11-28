const { AndroidConfig, withAndroidStyles } = require("expo/config-plugins");

// Some phones (for example MIUI "smart dark") darken an app's light views on
// their own while the phone is in night mode. The app draws its own Light or
// Dark palette, so it opts out of that forced darkening.
module.exports = function withNoForcedDark(config) {
  return withAndroidStyles(config, (result) => {
    result.modResults = AndroidConfig.Styles.assignStylesValue(
      result.modResults,
      {
        add: true,
        parent: AndroidConfig.Styles.getAppThemeGroup(),
        name: "android:forceDarkAllowed",
        value: "false",
      },
    );
    return result;
  });
};
