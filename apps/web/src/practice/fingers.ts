import { type FingerMap, fingerMap, type SkillProfile } from "@peckless/core";

/**
 * The finger map takes a moment to compute, and only changes when a run
 * adds evidence, so it is kept per profile until the next run.
 */
let cached: { key: string; read: FingerMap | null } | null = null;

export function fingersOf(profile: SkillProfile): FingerMap | null {
  // A profile changes when a run is added; the count of runs and pairs says so.
  const key = `${profile.sessions}:${Object.keys(profile.pairs).length}`;
  if (cached?.key !== key) cached = { key, read: fingerMap(profile, Date.now()) };
  return cached.read;
}
