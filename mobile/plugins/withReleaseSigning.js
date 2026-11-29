const { withAppBuildGradle } = require("expo/config-plugins");

// Signs release builds with a keystore that lives outside the repo.
// Settings are read at build time from ~/.ripewise-release/credentials.properties
// (storeFile, storePassword, keyAlias, keyPassword). Any key that is missing or
// empty there falls back to the same name prefixed with RIPEWISE_ and upper-cased
// in ~/.gradle/gradle.properties (RIPEWISE_STOREFILE, RIPEWISE_STOREPASSWORD, ...).
// storeFile may be an absolute path or start with "~/" (expanded against user.home).
// If anything is still missing, the release build FAILS, unless the environment
// variable RIPEWISE_ALLOW_DEBUG_SIGNING=1 is set (then it uses the debug key).
// Debug builds are unaffected.
const MARKER = "// ripewise-release-signing";
const TERNARY = "ripewiseReleaseSigning()";

const LOAD = `${MARKER}
def ripewiseSigning = new Properties()
def ripewiseSigningFile = new File(System.getProperty("user.home"), ".ripewise-release/credentials.properties")
if (ripewiseSigningFile.exists()) {
    ripewiseSigningFile.withInputStream { ripewiseSigning.load(it) }
}
["storeFile", "storePassword", "keyAlias", "keyPassword"].each { key ->
    if (!ripewiseSigning.getProperty(key)?.trim()) {
        def value = findProperty("RIPEWISE_" + key.toUpperCase())
        if (value) ripewiseSigning.setProperty(key, value.toString())
    }
}
def ripewiseSigningReady = ["storeFile", "storePassword", "keyAlias", "keyPassword"].every { ripewiseSigning.getProperty(it)?.trim() }
def ripewiseStoreFile = ripewiseSigning.getProperty("storeFile")?.trim()
if (ripewiseStoreFile?.startsWith("~/")) {
    ripewiseStoreFile = System.getProperty("user.home") + ripewiseStoreFile.substring(1)
}
def ripewiseReleaseSigning = {
    if (ripewiseSigningReady) return android.signingConfigs.release
    if (System.getenv("RIPEWISE_ALLOW_DEBUG_SIGNING") == "1") {
        logger.warn("RipeWise: release signing settings missing, using the DEBUG key (RIPEWISE_ALLOW_DEBUG_SIGNING=1).")
        return android.signingConfigs.debug
    }
    // Debug builds and syncs never need the release key; only a release task fails.
    if (!gradle.startParameter.taskNames.any { it.toLowerCase().contains("release") }) return android.signingConfigs.debug
    throw new GradleException("RipeWise release signing is not configured. Provide storeFile, storePassword, keyAlias and keyPassword in ~/.ripewise-release/credentials.properties (or RIPEWISE_* in ~/.gradle/gradle.properties), or set RIPEWISE_ALLOW_DEBUG_SIGNING=1 for a debug-signed build.")
}
`;

const SIGNING_CONFIG = `    signingConfigs {
        if (ripewiseSigningReady) {
            release {
                storeFile file(ripewiseStoreFile)
                storePassword ripewiseSigning.getProperty("storePassword").trim()
                keyAlias ripewiseSigning.getProperty("keyAlias").trim()
                keyPassword ripewiseSigning.getProperty("keyPassword").trim()
            }
        }`;

module.exports = function withReleaseSigning(config) {
  return withAppBuildGradle(config, (result) => {
    let src = result.modResults.contents;
    if (src.includes(MARKER)) return result;
    src = src.replace(/^android \{/m, `${LOAD}\nandroid {`);
    src = src.replace(/^    signingConfigs \{/m, SIGNING_CONFIG);
    // The release build type: use the release config (or fail loudly).
    src = src.replace(
      /(buildTypes \{[\s\S]*?release \{[\s\S]*?)signingConfig signingConfigs\.debug/,
      `$1signingConfig ${TERNARY}`,
    );
    for (const needle of [
      MARKER,
      "storeFile file(ripewiseStoreFile)",
      `signingConfig ${TERNARY}`,
    ]) {
      if (!src.includes(needle)) {
        throw new Error(
          `withReleaseSigning: could not patch android/app/build.gradle (missing "${needle}"); the Expo template changed.`,
        );
      }
    }
    result.modResults.contents = src;
    return result;
  });
};
