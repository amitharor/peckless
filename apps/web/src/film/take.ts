/**
 * What the film showed, logged while it was filmed on a seeded demo account:
 * every number here was read from the app on screen at that moment. It
 * belongs to public/film.mp4: change one only with the other.
 */
export const TAKE: {
  typo: ReadonlyArray<{ at: number; op: string; n?: number }>;
  keys: number;
  panels: ReadonlyArray<{
    t: number;
    kicker: string;
    from: number;
    to: number;
    digits: number;
    pre: string;
    post: string;
    say: string;
  }>;
  panelOff: ReadonlyArray<number>;
  chips: ReadonlyArray<{ t: number; text: string }>;
  rings: ReadonlyArray<{ t: number; x: number; y: number }>;
  lifts: readonly [number, number, number, number];
} = {
  typo: [
    {
      at: 150,
      op: "t",
    },
    {
      at: 270,
      op: "e",
    },
    {
      at: 390,
      op: "h",
    },
    {
      at: 500,
      op: "err",
      n: 1,
    },
    {
      at: 800,
      op: "bs",
    },
    {
      at: 900,
      op: "bs",
    },
    {
      at: 1000,
      op: "h",
    },
    {
      at: 1100,
      op: "e",
    },
    {
      at: 1260,
      op: "clear",
    },
    {
      at: 1260,
      op: "t",
    },
    {
      at: 1340,
      op: "e",
    },
    {
      at: 1420,
      op: "h",
    },
    {
      at: 1500,
      op: "err",
      n: 2,
    },
    {
      at: 1720,
      op: "bs",
    },
    {
      at: 1790,
      op: "bs",
    },
    {
      at: 1870,
      op: "h",
    },
    {
      at: 1950,
      op: "e",
    },
    {
      at: 2110,
      op: "clear",
    },
    {
      at: 2270,
      op: "t",
    },
    {
      at: 2350,
      op: "e",
    },
    {
      at: 2430,
      op: "h",
    },
    {
      at: 2500,
      op: "err",
      n: 3,
    },
  ],
  keys: 57820,
  panels: [
    {
      t: 13.51,
      kicker: "It found",
      from: 1,
      to: 2.1,
      digits: 1,
      pre: "",
      post: "×",
      say: "as likely to slip on pairs like ed, un, ki and ft",
    },
    {
      t: 16.0,
      kicker: "and",
      from: 1,
      to: 1.27,
      digits: 2,
      pre: "",
      post: "×",
      say: "as long on jumps between top and bottom rows",
    },
    {
      t: 20.5,
      kicker: "On keys it had never seen",
      from: 0,
      to: 29,
      digits: 0,
      pre: "+",
      post: "%",
      say: "better at timing than plain averages",
    },
  ],
  panelOff: [19.0, 23.01],
  chips: [
    {
      t: 6.4,
      text: "Every key, timed",
    },
    {
      t: 7.94,
      text: "Every slip, caught",
    },
    {
      t: 10.02,
      text: "",
    },
    {
      t: 25.61,
      text: "Built from your own misses",
    },
    {
      t: 29.02,
      text: "",
    },
  ],
  rings: [
    {
      t: 8.2,
      x: 600,
      y: 345,
    },
    {
      t: 25.26,
      x: 520,
      y: 520,
    },
  ],
  lifts: [6.0, 13.0, 20.0, 24.52],
};
