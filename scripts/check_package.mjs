/**
 * Builds @peckless/core as a package, installs the tarball into an empty
 * project, and runs the README's example there, in plain JavaScript and as
 * strict TypeScript. Catches what monorepo tests can't: a missing file in
 * the tarball, a broken export map, declarations that don't resolve.
 */
import { execFileSync } from "node:child_process";
import { mkdtempSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";

const root = resolve(import.meta.dirname, "..");
const run = (cmd, args, cwd = root) =>
  execFileSync(cmd, args, { cwd, stdio: ["ignore", "pipe", "inherit"], encoding: "utf8" });

rmSync(join(root, "packages/core/dist"), { recursive: true, force: true });
run("pnpm", ["exec", "tsc", "-p", "packages/core/tsconfig.build.json"]);
run("node", ["scripts/package_core.mjs"]);

const work = mkdtempSync(join(tmpdir(), "peckless-core-"));
try {
  run("npm", ["pack", join(root, "packages/core/dist"), "--pack-destination", work, "--silent"]);
  const tarball = readdirSync(work).find((name) => name.endsWith(".tgz"));
  if (!tarball) throw new Error("npm pack made no tarball");
  writeFileSync(
    join(work, "package.json"),
    JSON.stringify({ name: "consumer", private: true, type: "module" }),
  );
  run("npm", ["install", "--silent", "--no-audit", "--no-fund", `./${tarball}`], work);

  // The README example, as written, plus the words entry point.
  const example = `import { createTypist, replaySession } from "@peckless/core";
import { COMMON, FAMILIAR } from "@peckless/core/words";

const learner = createTypist();
const events = [..."hello"].map((char, i) => ({ type: "insert", char, at: i * 170 }));
const session = replaySession({ target: "hello" }, events);
learner.learn(session);
const result = { analysis: learner.analyze(), predicted: learner.predict("hello"), drill: learner.recommend() };
if (!Array.isArray(COMMON) || COMMON.length === 0 || !Array.isArray(FAMILIAR)) throw new Error("words missing");
console.log(JSON.stringify(result));
`;
  writeFileSync(join(work, "example.mjs"), example);
  const printed = run("node", ["example.mjs"], work);
  JSON.parse(printed);

  // The same in strict TypeScript, against the shipped declarations only.
  writeFileSync(
    join(work, "example.ts"),
    example.replace('({ type: "insert", char', '({ type: "insert" as const, char'),
  );
  writeFileSync(
    join(work, "tsconfig.json"),
    JSON.stringify({
      compilerOptions: {
        strict: true,
        noEmit: true,
        module: "nodenext",
        moduleResolution: "nodenext",
        target: "es2022",
        skipLibCheck: false,
        types: [],
      },
      files: ["example.ts"],
    }),
  );
  run(join(root, "node_modules/.bin/tsc"), ["-p", "tsconfig.json"], work);
  console.log(`@peckless/core: packed, installed and ran the README example (${tarball})`);
} finally {
  rmSync(work, { recursive: true, force: true });
}
