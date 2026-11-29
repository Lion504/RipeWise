// Copies ../THIRD_PARTY_NOTICES.md into src/thirdPartyNotices.ts so the full
// licence texts ship inside the app. Run `bun run notices` after editing the
// markdown file; tests/thirdPartyNotices.test.ts fails when they differ.
const fs = require("fs");
const path = require("path");
const text = fs.readFileSync(
  path.join(__dirname, "../../THIRD_PARTY_NOTICES.md"),
  "utf8",
);
const out = `// Generated from THIRD_PARTY_NOTICES.md by scripts/syncNotices.js. Do not edit.\nexport const THIRD_PARTY_NOTICES = ${JSON.stringify(text)};\n`;
fs.writeFileSync(path.join(__dirname, "../src/thirdPartyNotices.ts"), out);
