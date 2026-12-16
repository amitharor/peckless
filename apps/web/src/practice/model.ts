import {
  type Bandit,
  emptyBandit,
  emptyModel,
  learnRun,
  MODEL_VERSION,
  type Prior,
  type Recent,
  repairModel,
  type SessionState,
  startRecent,
  type TypistModel,
} from "@peckless/core";
import { deviceKey, read, write } from "../account/vault.js";

/**
 * The typist model, and the drill bandit that travels with it in the same
 * synced document. The model learns after every Flow, Code and Drill run.
 */
export function loadModel(): TypistModel {
  const stored = read<Partial<TypistModel>>("model");
  return stored?.version === MODEL_VERSION && stored.slip && stored.time && stored.score
    ? repairModel(stored as TypistModel)
    : emptyModel(cachedPrior());
}

const PRIOR_KEY = "peckless.prior.v1";

/** The average of other typists' models, if one has been fetched. */
export function cachedPrior(): Prior | null {
  try {
    const stored = JSON.parse(window.localStorage.getItem(PRIOR_KEY) ?? "null") as Prior | null;
    return stored?.slip && stored.time ? stored : null;
  } catch {
    return null;
  }
}

/**
 * Fetches the prior from other typists once, for a model that hasn't
 * started yet. Without one, a new model starts from zero as before.
 */
export async function primePrior(): Promise<void> {
  if (loadModel().score.keys > 0) return;
  try {
    const response = await fetch("/api/prior");
    if (!response.ok) return;
    const { prior } = (await response.json()) as { prior: Prior | null };
    if (prior) window.localStorage.setItem(PRIOR_KEY, JSON.stringify(prior));
  } catch {
    // Offline or no prior yet: the model starts from zero.
  }
}

export function loadBandit(): Bandit {
  const stored = read<{ bandit?: Bandit }>("model");
  return stored?.bandit?.arms ? stored.bandit : emptyBandit();
}

export function saveBandit(bandit: Bandit): void {
  write("model", { ...loadModel(), bandit });
}

/** Kept keys, compactly: [habit bits, slipped, gap in ms or -1, run]. */
type StoredRecent = { from: number; keys: [number, 0 | 1, number, number][] };

/**
 * The recent keys the refit learns from. They stay on this device: only the
 * model's weights sync. Keys that can't belong to this model (it was reset,
 * or the account changed) start again from nothing.
 */
function loadRecent(model: TypistModel): Recent {
  try {
    const stored = JSON.parse(
      window.localStorage.getItem(deviceKey("recent.v1")) ?? "null",
    ) as StoredRecent | null;
    if (!stored || !Array.isArray(stored.keys) || stored.from > model.slip.n) {
      return startRecent(model);
    }
    if (model.slip.n === 0 && stored.keys.length > 0) return startRecent(model);
    return {
      from: stored.from,
      keys: stored.keys.map(([bits, slipped, gap, run]) => ({
        bits,
        slipped: slipped === 1,
        gapMs: gap < 0 ? null : gap,
        run,
      })),
    };
  } catch {
    return startRecent(model);
  }
}

function saveRecent(recent: Recent): void {
  const stored: StoredRecent = {
    from: recent.from,
    keys: recent.keys.map((key) => [key.bits, key.slipped ? 1 : 0, key.gapMs ?? -1, key.run]),
  };
  try {
    window.localStorage.setItem(deviceKey("recent.v1"), JSON.stringify(stored));
  } catch {
    // Without storage the model still learns key by key.
  }
}

/**
 * Learns from a finished run: key by key, then a refit on this device's
 * recent runs (packages/core/src/refit.ts). The model goes with the account;
 * the recent keys stay here.
 */
export function learnFrom(state: SessionState): TypistModel {
  const before = loadModel();
  const { model, recent } = learnRun(before, loadRecent(before), state);
  saveRecent(recent);
  write("model", { ...model, bandit: loadBandit() });
  return model;
}
