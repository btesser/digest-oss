// Screen exactly the staged bytes or the committed tree. Never print a matched string.
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
const git = (...args) => execFileSync("git", args, { maxBuffer: 16 * 1024 * 1024 });
const top = new Set([
  "README.md",
  "LICENSE",
  "SECURITY.md",
  "CONTRIBUTING.md",
  ".gitignore",
  "package.json",
  "package-lock.json",
  "tsconfig.json",
  "next.config.ts",
  "proxy.ts",
  "postcss.config.mjs",
]);
const sources = [
  /^mobile\/(README\.md|\.gitignore)$/,
  /^mobile\/android\/(settings\.gradle|gradle\.properties|app\/build\.gradle)$/,
  /^mobile\/android\/app\/src\/main\/(AndroidManifest|res\/(drawable\/leaf|values\/strings|xml\/(files|shortcuts|extraction)))\.xml$/,
  /^mobile\/android\/app\/src\/main\/java\/org\/digestjournal\/mobile\/[A-Za-z]+\.java$/,
  /^mobile\/ios\/(project\.yml|Digest\.xcodeproj\/project\.pbxproj)$/,
  /^mobile\/ios\/Digest\/([A-Za-z]+\.swift|Info\.plist|Assets\.xcassets\/(AppIcon\.appiconset\/)?Contents\.json)$/,

  /^(app|components|lib|db)\/[\w./[\]-]+\.(css|tsx?|mts)$/,
  /^scripts\/(whoop\/)?[\w-]+\.(mjs|mts|py)$/,
  /^tests\/[\w.-]+\.mjs$/,
  /^tests\/terminal\.py$/,
  /^drizzle\/\d{4}_[\w-]+\.sql$/,
  /^public\/(favicon\.svg|food-art\/[a-z]+\.svg|manifest\.webmanifest|sw\.js)$/,
  /^docs\/[\w-]+\.md$/,
  /^docs\/(\.nojekyll|index\.html|demo\/(leaf\.svg|connections\.js|site\.css|site\.js|week\.js))$/,
  /^\.github\/(workflows\/checks\.yml|dependabot\.yml|ISSUE_TEMPLATE\.md)$/,
  /^\.githooks\/pre-commit$/,
];
// Only reviewed icons, artwork and synthetic demo captures may bypass the text checks.
const reviewedAssets = new Map([
  ["docs/demo/connected.webp", "83b7956513173cd068177ca36d4742b437ed4ca7e7280d44ad08217c9aef3a0d"],
  ["docs/demo/foods.webp", "1aa48ceeec586484fbe62722bba6800ff2b1f1423f9053fdf89aedacb6f5d7f3"],
  ["docs/demo/cover.jpg", "217e8d1caf4a18f19c3420a21faa1408b8c16522a79ebc2af8b8b66269066e10"],
  ["docs/demo/correlations.png", "7ce3977da77a904f8b82158fdd6c3ba958d8f08a1eab5a960519a3cba63c7cc3"],
  ["docs/demo/journal.png", "0a59390a64974d9dee9d4e6951cd2021f46bec56303815ee4bb16a0c0f962f38"],
  [
    "mobile/ios/Digest/Assets.xcassets/AppIcon.appiconset/AppIcon.png",
    "a0ac33d92295d52ba913fc021cb55d1fc8ce7c208801edc739d1d784bb225030",
  ],
  ["public/icon-192.png", "6720fefb097879320955d49ff1157cee989bba942497ec017b99baec1e30fcae"],
  ["public/icon-512.png", "6852975a29f9e5f51fda7a9e9d56a37aba3c8dcb1aa164f284bc1ca5eb712f66"],
]);
const rules = [
  ["home path", /\/(?:Users|Volumes|home)\/[\w.-]+|[A-Z]:\\Users\\/],
  ["private key", /-----BEGIN (?:[A-Z]+ )?PRIVATE KEY-----/],
  [
    "credential",
    /\b(?:sk-(?:proj-)?[A-Za-z0-9_-]{24,}|gh[pousr]_[0-9A-Za-z]{30,}|github_pat_[A-Za-z0-9_]{30,}|AKIA[A-Z0-9]{16})\b/,
  ],
  ["credential literal", /(?:bearer\s+|(?:password|api[_-]?key|token|secret)\s*[:=]\s*['"])[\w.+/-]{24,}/i],
  ["email address", /[\w.+-]+@[\w.-]+\.[a-z]{2,}\b/i],
  ["embedded media", /data:[\w/+.-]+;base64,[\w+/]{80}/i],
  ["record identifier", /\b[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}\b/i],
  ["data migration", /^\s*(?:INSERT|REPLACE)\s+INTO\s+[\w"']+/im],
];
const committed = process.argv.includes("--head");
const entries = git(...(committed ? ["ls-tree", "-r", "-z", "HEAD"] : ["ls-files", "--stage", "-z"]))
  .toString()
  .split("\0")
  .filter(Boolean);
let issues = 0;
function fail(index, reason) {
  console.error("Review Git item " + (index + 1) + " · " + reason + " (content hidden)");
  issues++;
}
for (const [i, entry] of entries.entries()) {
  const split = entry.indexOf("\t");
  const file = entry.slice(split + 1);
  const [mode, id] = entry.slice(0, split).replace(" blob ", " ").split(" ");
  if (!/^100(644|755)$/.test(mode)) {
    fail(i, "unexpected file type");
    continue;
  }
  if (!top.has(file) && !sources.some((rule) => rule.test(file)) && !reviewedAssets.has(file)) {
    fail(i, "file outside the public source list");
    continue;
  }
  const bytes = git("cat-file", "blob", id);
  if (reviewedAssets.has(file)) {
    if (createHash("sha256").update(bytes).digest("hex") !== reviewedAssets.get(file))
      fail(i, "unreviewed binary asset");
    continue;
  }
  if (bytes.length > 1024 * 1024 || bytes.includes(0)) {
    fail(i, "large or binary file");
    continue;
  }
  const content = new TextDecoder("utf-8", { fatal: true }).decode(bytes);
  if (file === "package-lock.json") {
    for (const pkg of Object.values(JSON.parse(content).packages))
      if (pkg.resolved && !pkg.resolved.startsWith("https://registry.npmjs.org/"))
        fail(i, "unexpected dependency location");
  }
  for (const [reason, rule] of rules) {
    if (reason === "data migration" && !file.endsWith(".sql")) continue;
    if (rule.test(content)) fail(i, reason);
  }
}
if (issues || !entries.length) process.exitCode = 1;
else
  console.log(
    "Privacy screen passed for " + entries.length + " files. Review the diff for personal context too.",
  );
