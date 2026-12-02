import { emptyProfile, type SkillProfile } from "@peckless/core";

/**
 * The learner profile, kept on this device for now. Cloud sync replaces
 * this store in M2; the profile shape stays the same.
 */
const STORAGE_KEY = "peckless.skills.v1";

export function loadProfile(): SkillProfile {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    const parsed = raw ? (JSON.parse(raw) as Partial<SkillProfile>) : null;
    if (parsed?.version === 1 && parsed.keys && parsed.pairs) return parsed as SkillProfile;
  } catch {
    // Unreadable storage means starting fresh, never crashing practice.
  }
  return emptyProfile();
}

export function saveProfile(profile: SkillProfile): boolean {
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(profile));
    return true;
  } catch {
    return false;
  }
}
