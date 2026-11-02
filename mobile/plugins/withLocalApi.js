const { withAndroidManifest } = require("expo/config-plugins");

// Sprint 1 sends photos to the user's HTTP API on the local Wi-Fi network.
module.exports = function withLocalApi(config) {
  return withAndroidManifest(config, (result) => {
    const application = result.modResults.manifest.application?.[0];
    if (application) application.$["android:usesCleartextTraffic"] = "true";
    return result;
  });
};
