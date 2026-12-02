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
  ["right pinky", "0p;/'[]-=\\"],
];

/** Kept beside the finger table so finger lookups work for shifted characters. */
const SHIFTED_BASE: Readonly<Record<string, string>> = {
  "!": "1",
  "@": "2",
  "#": "3",
  $: "4",
  "%": "5",
  "^": "6",
  "&": "7",
  "*": "8",
  "(": "9",
  ")": "0",
  _: "-",
  "+": "=",
  "{": "[",
  "}": "]",
  "|": "\\",
  ":": ";",
  '"': "'",
  "<": ",",
  ">": ".",
  "?": "/",
};

/** Every row of the guide keyboard, top to bottom. */
export const GUIDE_ROWS: ReadonlyArray<string> = [
  "1234567890-=",
  "qwertyuiop[]\\",
  "asdfghjkl;'",
  "zxcvbnm,./",
];

export const KEYBOARD_ROWS: ReadonlyArray<string> = ["qwertyuiop", "asdfghjkl;", "zxcvbnm,./"];

/** The home row keys where each finger rests. */
export const HOME_KEYS = "asdfjkl;";

export function fingerFor(char: string): string | null {
  if (char === " ") return "thumb";
  if (char === "L") return "left pinky";
  if (char === "R") return "right pinky";
  const key = SHIFTED_BASE[char] ?? char.toLowerCase();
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

/** Skill ids for the two Shift keys. Letters are stored lowercase, so these are free. */
export const SHIFT_LEFT = "L";
export const SHIFT_RIGHT = "R";

const KEY_NAMES: Readonly<Record<string, string>> = {
  [SHIFT_LEFT]: "left Shift",
  [SHIFT_RIGHT]: "right Shift",
  "'": "apostrophe",
  "-": "hyphen",
  "=": "equals",
  "[": "left bracket",
  "]": "right bracket",
  "\\": "backslash",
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

/** Characters typed with Shift held, and the key each one sits on. */
const SHIFTED: Readonly<Record<string, string>> = {
  "!": "1",
  "@": "2",
  "#": "3",
  $: "4",
  "%": "5",
  "^": "6",
  "&": "7",
  "*": "8",
  "(": "9",
  ")": "0",
  _: "-",
  "+": "=",
  "{": "[",
  "}": "]",
  "|": "\\",
  ":": ";",
  '"': "'",
  "<": ",",
  ">": ".",
  "?": "/",
};
const UNSHIFTED = Object.fromEntries(Object.entries(SHIFTED).map(([up, base]) => [base, up]));

/** The physical key a character is typed on: "A" and "a" share one, so do "!" and "1". */
export function baseKey(char: string): string {
  return SHIFTED[char] ?? char.toLowerCase();
}

export function needsShift(char: string): boolean {
  return char in SHIFTED || (char !== char.toLowerCase() && char === char.toUpperCase());
}

/** The Shift held version of a key, when it has one. */
export function shifted(char: string): string {
  return UNSHIFTED[char] ?? char.toUpperCase();
}

/** Which Shift to hold for a character: always the hand that is not typing it. */
export function shiftFor(char: string): "left" | "right" | null {
  if (!needsShift(char)) return null;
  const finger = fingerFor(baseKey(char));
  if (!finger) return null;
  return finger.startsWith("left") ? "right" : "left";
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
  const name = keyName(char);
  if (char === SHIFT_LEFT || char === SHIFT_RIGHT) {
    const other = char === SHIFT_LEFT ? "right" : "left";
    return `${name[0]?.toUpperCase()}${name.slice(1)}: ${finger}. Hold it while your ${other} hand types the capital, then let go. Shift is always held by the hand that is not typing.`;
  }
  const home = homeKeyFor(char);
  if (!finger || !home) return name;
  if (home === char) {
    const bump = char === "f" || char === "j" ? " Feel for the small bump on it." : "";
    return `${name} is a home key: your ${finger} rests on it.${bump}`;
  }
  const position = keyPosition(char);
  const inward = "tgbyhn56".includes(char);
  const vertical = /[0-9=-]/.test(char)
    ? "up two rows"
    : position?.row === 0 || "[]\\".includes(char)
      ? "up"
      : position?.row === 2
        ? "down"
        : "";
  const sideways = inward ? "inward" : "[]'\\=-".includes(char) ? "outward" : "";
  const direction = [vertical, sideways].filter(Boolean).join(" and ");
  return `${name}: ${finger}. Reach ${direction} from ${keyName(home)}, then come straight back.`;
}
