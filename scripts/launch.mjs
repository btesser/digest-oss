// Keep the Node version check ahead of native SQLite imports.
const [major, minor] = process.versions.node.split(".").map(Number);
if (major < 24 || (major === 24 && minor < 12)) {
  console.error("Install Node 24.12 or later with npm, then retry npm start.");
  process.exitCode = 1;
} else {
  await import("./digest.mjs");
}
