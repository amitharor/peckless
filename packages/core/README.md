# @peckless/core

Build a private ESM preview from the repository root with Node 22+ and pnpm.

```sh
pnpm exec tsc -p packages/core/tsconfig.build.json
node scripts/package_core.mjs
npm pack ./packages/core/dist
```

Install the resulting tarball by path in a separate project. No database, browser, network or React dependency is required.

```js
import { createTypist, replaySession } from "@peckless/core";

const learner = createTypist();
const events = [..."hello"].map((char, i) => ({ type: "insert", char, at: i * 170 }));
const session = replaySession({ target: "hello" }, events);
learner.learn(session);
console.log(learner.analyze(), learner.predict("hello"), learner.recommend());
```

Use monotonic milliseconds. Feed completed eligible runs once in chronological order. A new instance starts empty. Replaying the same run twice trains twice. Outputs stay null or empty until the corresponding head beats its baseline with enough evidence. Word risk approximates independent slips, and timing sums typical gaps excluding the first key. Recommendations use predicted slip difficulty. The API is experimental. Keep the SCOWL notice in words/common.js when redistributing.
