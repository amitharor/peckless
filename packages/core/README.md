# @peckless/core

The engine behind Peckless as a plain TypeScript package: the session
reducer, scoring, the typing model and the word lists. It has no
dependencies: no database, browser, network or React.

It isn't on npm. To try it, build a tarball from the repository root with
Node 22 or later and pnpm:

```sh
pnpm exec tsc -p packages/core/tsconfig.build.json
node scripts/package_core.mjs
npm pack ./packages/core/dist
```

Then install the tarball by its path in another project. CI does the same
on every pull request (`node scripts/check_package.mjs`): it installs the
tarball into an empty project and runs the example below, as JavaScript
and as strict TypeScript.

```js
import { createTypist, replaySession } from "@peckless/core";

const learner = createTypist();
const events = [..."hello"].map((char, i) => ({
  type: "insert",
  char,
  at: i * 170,
}));
const session = replaySession({ target: "hello" }, events);
learner.learn(session);
console.log(learner.analyze(), learner.predict("hello"), learner.recommend());
```

- **Times** are milliseconds from a clock that only goes forward, like
  `performance.now()`.
- **Learning.** Give `learn` each finished run once, oldest first. A new
  learner starts empty, and the same run given twice trains twice. Like the
  app, it learns each key, then refits on the last 30 runs it was given,
  keeping those keys in memory only. Pasted, composed and unverified runs
  are skipped.
- **Silence first.** `analyze`, `predict` and `recommend` return empty
  lists or nulls until a side of the model predicts better than the
  typist's own averages, as in the app. With one side trusted, the other
  side's factors read 1.
- **Predictions.** `slipChance` treats the keys of a word as independent.
  `typicalGapSumMs` adds up the typical time of each key after the first,
  so it's a planning estimate, not a finishing time. `recommend` picks
  words the model expects you to slip on.
- **Words.** `@peckless/core/words` exports `COMMON` and `FAMILIAR`. They
  come from SCOWL; keep the notice at the top of `words/common.js` if you
  pass them on.

The API is a preview and may change.
