import { fetchRuns, getState, type Run, runsThisVisit } from "./vault.js";

let server: Promise<ReadonlyArray<Run>> | null = null;

/**
 * Every run on the account, plus this visit's runs that may not have
 * reached the server yet; a guest's runs are this visit's. The account's
 * runs are fetched once per visit, since this visit's are added locally.
 */
export async function allRuns(): Promise<ReadonlyArray<Run>> {
  if (!getState().account) return runsThisVisit();
  server ??= fetchRuns().catch(() => {
    server = null;
    return [];
  });
  const stored = await server;
  const known = new Set(stored.map((run) => new Date(run.finishedAt).getTime()));
  return [
    ...stored,
    ...runsThisVisit().filter((run) => !known.has(new Date(run.finishedAt).getTime())),
  ];
}
