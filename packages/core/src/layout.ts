/**
 * Recommended fingers for US QWERTY touch typing.
 * This is guidance only: the app can not observe which finger was used.
 */
const FINGERS: ReadonlyArray<readonly [string, string]> = [
  ["left pinky", "1qaz"],
  ["left ring finger", "2wsx"],
  ["left middle finger", "3edc"],
  ["left index finger", "45rtfgvb"],
  ["right index finger", "67yuhjnm"],
  ["right middle finger", "8ik,"],
  ["right ring finger", "9ol."],
  ["right pinky", "0p;/'[]-="],
];

export const KEYBOARD_ROWS: ReadonlyArray<string> = ["qwertyuiop", "asdfghjkl;", "zxcvbnm,./"];

/** The home row keys where each finger rests. */
export const HOME_KEYS = "asdfjkl;";

export function fingerFor(char: string): string | null {
  if (char === " ") return "thumb";
  const key = char.toLowerCase();
  for (const [finger, keys] of FINGERS) {
    if (keys.includes(key)) return finger;
  }
  return null;
}

/** The home row key that the finger for `char` rests on. */
export function homeKeyFor(char: string): string | null {
  const finger = fingerFor(char);
  if (!finger || finger === "thumb") return null;
  return [...HOME_KEYS].find((home) => fingerFor(home) === finger) ?? null;
}

const KEY_NAMES: Readonly<Record<string, string>> = {
  ",": "comma",
  ".": "period",
  ";": "semicolon",
  "/": "slash",
  " ": "space",
};

/** How a key is named in teaching text. */
export function keyName(char: string): string {
  return KEY_NAMES[char] ?? char.toUpperCase();
}

/** Row and staggered column of a key, or null if it is not on the three rows. */
export function keyPosition(char: string): { row: number; column: number } | null {
  const key = char.toLowerCase();
  const stagger = [0, 0.25, 0.75];
  for (let row = 0; row < KEYBOARD_ROWS.length; row++) {
    const index = KEYBOARD_ROWS[row]?.indexOf(key) ?? -1;
    if (index >= 0) return { row, column: index + (stagger[row] ?? 0) };
  }
  return null;
}

/** The same finger's key on the other hand, in the same row. */
export function mirrorKey(char: string): string | null {
  const key = char.toLowerCase();
  for (const row of KEYBOARD_ROWS) {
    const index = row.indexOf(key);
    if (index >= 0) return row[row.length - 1 - index] ?? null;
  }
  return null;
}

/** One sentence on which finger presses a key and how it gets there. */
export function teachKey(char: string): string {
  const finger = fingerFor(char);
  const home = homeKeyFor(char);
  const name = keyName(char);
  if (!finger || !home) return name;
  if (home === char) {
    const bump = char === "f" || char === "j" ? " Feel for the small bump on it." : "";
    return `${name} is a home key: your ${finger} rests on it.${bump}`;
  }
  const row = keyPosition(char)?.row ?? 1;
  const inward = "tgbyhn".includes(char);
  const vertical = row === 0 ? "up" : row === 2 ? "down" : "";
  const direction = [vertical, inward ? "inward" : ""].filter(Boolean).join(" and ");
  return `${name}: ${finger}. Reach ${direction} from ${keyName(home)}, then come straight back.`;
}
