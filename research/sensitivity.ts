import {
  emptyModel,
  FEATURES,
  keystrokes,
  slipChance,
  trainModel,
} from "../packages/core/src/index.js";
import { makeTypist, typeRun } from "./simulate.js";

const rows: number[][] = [];
for (let id = 1; id <= 40; id++) {
  const person = makeTypist(id);
  let model = emptyModel();
  const losses = FEATURES.map(() => 0);
  let count = 0;
  for (let run = 1; run <= 25; run++) {
    const session = typeRun(person, 1000 * id + run);
    if (run <= 20) {
      model = trainModel(model, session);
      continue;
    }
    for (const { x, slipped } of keystrokes(session)) {
      count++;
      FEATURES.forEach((_, i) => {
        const input = [...x];
        if (i > 0) input[i] = 0;
        const error = slipChance(model, input) - Number(slipped);
        losses[i] = (losses[i] ?? 0) + error * error;
      });
    }
  }
  if (!count) throw new Error("Empty holdout");
  rows.push(losses.map((value) => value / count));
}

const means = FEATURES.map(
  (_, i) => rows.reduce((sum, row) => sum + (row[i] ?? 0), 0) / rows.length,
);
const base = means[0] ?? 0;
const scale = 270 / Math.max(1e-12, ...means.slice(1).map((n) => Math.abs(n - base)));
console.log("# Slip prediction sensitivity\n");
console.log(`Full model Brier score ${base.toFixed(6)}. Lower is better.\n`);
console.log("40 simulated typists, 20 training runs and five future runs each. Equal typist weight.");
console.log("Bars show absolute change when masking a feature at inference. Positive means worse.");
console.log("This measures reliance, not causality or the effect of retraining.\n");
console.log("| Masked input | Brier change | Magnitude |");
console.log("| --- | ---: | :--- |");
FEATURES.slice(1).forEach(({ id }, i) => {
  const delta = (means[i + 1] ?? 0) - base;
  const bar = "█".repeat(Math.round((Math.abs(delta) * scale) / 10));
  console.log(`| ${id} | ${delta.toFixed(7)} | ${bar} |`);
});
