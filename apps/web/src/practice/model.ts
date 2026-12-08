import {
  type Bandit,
  emptyBandit,
  emptyModel,
  MODEL_VERSION,
  type SessionState,
  type TypistModel,
  trainModel,
} from "@peckless/core";
import { read, write } from "../account/vault.js";

/**
 * The typist model, and the drill bandit that travels with it in the same
 * synced document. The model learns after every Flow, Code and Drill run.
 */
export function loadModel(): TypistModel {
  const stored = read<Partial<TypistModel>>("model");
  return stored?.version === MODEL_VERSION && stored.slip && stored.time && stored.score
    ? (stored as TypistModel)
    : emptyModel();
}

export function loadBandit(): Bandit {
  const stored = read<{ bandit?: Bandit }>("model");
  return stored?.bandit?.arms ? stored.bandit : emptyBandit();
}

export function saveBandit(bandit: Bandit): void {
  write("model", { ...loadModel(), bandit });
}

/** Learns from a finished run and keeps the result with the account. */
export function learnFrom(state: SessionState): TypistModel {
  const model = trainModel(loadModel(), state);
  write("model", { ...model, bandit: loadBandit() });
  return model;
}
