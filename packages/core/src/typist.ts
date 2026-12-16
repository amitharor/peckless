import { emptyModel, factors, hardestWords, modelQuality, wordDifficulty } from "./model.js";
import { learnRun, type Recent, startRecent } from "./refit.js";
import type { SessionState } from "./session.js";

/**
 * One typist's model, in memory, with nothing shared between instances.
 * Feed each finished run exactly once, oldest first. Everything it reports
 * stays empty or null until that side of the model beats the typist's own
 * averages, the same rule the app follows.
 */
export function createTypist() {
  let model = emptyModel();
  let recent: Recent = startRecent(model);
  return {
    learn(session: SessionState) {
      if (session.status !== "finished") throw new Error("Finish the session before learning");
      ({ model, recent } = learnRun(model, recent, session));
      return modelQuality(model);
    },
    analyze() {
      const quality = modelQuality(model);
      // A side that isn't trusted reports every factor as 1.
      return { quality, factors: quality.ready ? factors(model) : [] };
    },
    recommend(seed = 1) {
      return modelQuality(model).slipsTrusted ? hardestWords(model, 12, seed) : [];
    },
    predict(word: string) {
      if (!/^[a-z]+$/.test(word)) throw new Error("Use one lowercase English word");
      const quality = modelQuality(model);
      const result = wordDifficulty(model, word);
      return {
        slipChance: quality.slipsTrusted ? result.slipChance : null,
        typicalGapSumMs: quality.timingTrusted ? result.ms : null,
      };
    },
  };
}
