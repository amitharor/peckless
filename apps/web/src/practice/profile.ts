import { emptyProfile, type SkillProfile } from "@peckless/core";
import { read, write } from "../account/vault.js";

/** The learner profile. Where it is kept is the vault's business. */
export function loadProfile(): SkillProfile {
  const stored = read<Partial<SkillProfile>>("skills");
  if (stored?.version === 1 && stored.keys && stored.pairs) return stored as SkillProfile;
  return emptyProfile();
}

/** Returns whether the profile will outlive this tab. */
export function saveProfile(profile: SkillProfile): boolean {
  return write("skills", profile);
}
