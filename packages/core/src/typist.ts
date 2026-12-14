import {
  emptyModel,
  factors,
  hardestWords,
  modelQuality,
  trainModel,
  wordDifficulty,
} from "./model.js";
import type { SessionState } from "./session.js";

/** One isolated, in-memory learner. Supply each finished run exactly once. */
export function createTypist() {
  let model = emptyModel();
  return {
    learn(session: SessionState) {
      if (session.status !== "finished") throw new Error("Finish the session before learning");
      model = trainModel(model, session);
      return modelQuality(model);
    },
    analyze() {
      return { quality: modelQuality(model), factors: factors(model) };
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
