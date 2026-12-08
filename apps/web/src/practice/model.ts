import {
  emptyModel,
  MODEL_VERSION,
  type SessionState,
  type TypistModel,
  trainModel,
} from "@peckless/core";
import { read, write } from "../account/vault.js";

/** The typist model. It learns after every Flow, Code and Drill run. */
export function loadModel(): TypistModel {
  const stored = read<Partial<TypistModel>>("model");
  return stored?.version === MODEL_VERSION && stored.slip && stored.time && stored.score
    ? (stored as TypistModel)
    : emptyModel();
}

/** Learns from a finished run and keeps the result with the account. */
export function learnFrom(state: SessionState): TypistModel {
  const model = trainModel(loadModel(), state);
  write("model", model);
  return model;
}
