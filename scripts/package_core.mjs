import { copyFile, mkdir, writeFile } from "node:fs/promises";

const dir = "packages/core/dist";
await mkdir(dir, { recursive: true });
await copyFile("LICENSE", `${dir}/LICENSE`);
await copyFile("packages/core/README.md", `${dir}/README.md`);
const manifest = {
  name: "@peckless/core",
  version: "0.1.0-preview.0",
  private: true,
  type: "module",
  license: "MIT",
  exports: {
    ".": { types: "./index.d.ts", import: "./index.js" },
    "./words": { types: "./words/common.d.ts", import: "./words/common.js" },
  },
};
await writeFile(`${dir}/package.json`, `${JSON.stringify(manifest, null, 2)}\n`);
