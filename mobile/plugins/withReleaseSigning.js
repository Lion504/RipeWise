const { withAppBuildGradle } = require("expo/config-plugins");

// Signs release builds with a keystore that lives outside the repo.
// Settings are read at build time from ~/.ripewise-release/credentials.properties
// (storeFile, storePassword, keyAlias, keyPassword) or, as a fallback, from the
// same names prefixed with RIPEWISE_ in ~/.gradle/gradle.properties.
// Without either, release builds keep the debug signature (so a fresh checkout still builds).
const MARKER = "// ripewise-release-signing";

const LOAD = `${MARKER}
def ripewiseSigning = new Properties()
def ripewiseSigningFile = new File(System.getProperty("user.home"), ".ripewise-release/credentials.properties")
if (ripewiseSigningFile.exists()) {
    ripewiseSigningFile.withInputStream { ripewiseSigning.load(it) }
} else {
    ["storeFile", "storePassword", "keyAlias", "keyPassword"].each { key ->
        def value = findProperty("RIPEWISE_" + key.toUpperCase())
        if (value) ripewiseSigning.setProperty(key, value.toString())
    }
}
def ripewiseSigningReady = ["storeFile", "storePassword", "keyAlias", "keyPassword"].every { ripewiseSigning.getProperty(it) }
`;

const SIGNING_CONFIG = `    signingConfigs {
        if (ripewiseSigningReady) {
            release {
                storeFile file(ripewiseSigning.getProperty("storeFile"))
                storePassword ripewiseSigning.getProperty("storePassword")
                keyAlias ripewiseSigning.getProperty("keyAlias")
                keyPassword ripewiseSigning.getProperty("keyPassword")
            }
        }`;

module.exports = function withReleaseSigning(config) {
  return withAppBuildGradle(config, (result) => {
    let src = result.modResults.contents;
    if (src.includes(MARKER)) return result;
    src = src.replace(/^android \{/m, `${LOAD}\nandroid {`);
    src = src.replace(/^    signingConfigs \{/m, SIGNING_CONFIG);
    // The release build type: use the release config when present.
    src = src.replace(
      /(buildTypes \{[\s\S]*?release \{[\s\S]*?)signingConfig signingConfigs\.debug/,
      "$1signingConfig ripewiseSigningReady ? signingConfigs.release : signingConfigs.debug",
    );
    result.modResults.contents = src;
    return result;
  });
};
