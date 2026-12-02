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
