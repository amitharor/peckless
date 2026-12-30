import { MONO, SANS } from "./posterFonts.js";
import type { Snapshot } from "./statsRepo.js";

/**
 * The stats repository's README poster: one SVG, redrawn after every run.
 * GitHub shows README images through a proxy that runs no scripts and
 * loads no web fonts, so everything is drawn here, fonts are embedded, and
 * the motion is CSS (switched off for reduced motion).
 *
 * Peckless's look, pushed: warm paper, ink outlines with hard shadows,
 * yolk highlights. Two series colours, checked for contrast and colour
 * blindness on the paper: orange for slips, violet for key times.
 */

export interface PosterRun {
  readonly finishedAt: string;
  readonly mode: string;
  readonly wpm: number | null;
  readonly accuracyPercent: number | null;
  readonly seconds: number | null;
  readonly counts: boolean;
}

const W = 1000;
const PAD = 48;
const INNER = W - PAD * 2;

const C = {
  paper: "#fbf3e4",
  raised: "#fffaf0",
  ink: "#1b1530",
  soft: "#5b5470",
  rule: "#e6dac4",
  yolk: "#ffb81c",
  slips: "#e4572e",
  times: "#5b45b8",
  heat: ["#efe4cf", "#ffe3a0", "#ffc94d", "#f0a500", "#b87600"],
} as const;

const esc = (text: string) =>
  text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
const n = (value: number, places = 0) => Number(value.toFixed(places)).toString();
const MODES: Record<string, string> = {
  flow: "Flow",
  drill: "Drill",
  code: "Code",
  learn: "Learn",
};
const modeName = (mode: string) => MODES[mode] ?? mode;

/** Calendar day and hour of a moment in the typist's time zone. */
function localParts(iso: string, timeZone: string) {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    hourCycle: "h23",
  }).formatToParts(new Date(iso));
  const get = (type: string) => parts.find((p) => p.type === type)?.value ?? "00";
  return { day: `${get("year")}-${get("month")}-${get("day")}`, hour: Number(get("hour")) % 24 };
}

const longDate = (iso: string, timeZone: string) =>
  new Intl.DateTimeFormat("en-US", {
    timeZone,
    weekday: "short",
    month: "short",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit",
  }).format(new Date(iso));

const shortDate = (day: string) =>
  new Intl.DateTimeFormat("en-US", { month: "short", day: "numeric", timeZone: "UTC" }).format(
    new Date(`${day}T12:00:00Z`),
  );

/** Adds days to a yyyy-mm-dd day. */
const addDays = (day: string, days: number) => {
  const date = new Date(`${day}T12:00:00Z`);
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
};

/** A box in Peckless's style: ink outline, hard shadow down and to the right. */
const card = (x: number, y: number, w: number, h: number, fill: string = C.raised, shadow = 6) =>
  `<rect x="${x + shadow}" y="${y + shadow}" width="${w}" height="${h}" rx="22" fill="${C.ink}"/>` +
  `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="22" fill="${fill}" stroke="${C.ink}" stroke-width="3"/>`;

const text = (
  x: number,
  y: number,
  content: string,
  size: number,
  options: { weight?: number; fill?: string; anchor?: string; mono?: boolean; cls?: string } = {},
) =>
  `<text x="${x}" y="${y}" font-size="${size}" font-weight="${options.weight ?? 500}" fill="${options.fill ?? C.ink}"${
    options.anchor ? ` text-anchor="${options.anchor}"` : ""
  } font-family="${options.mono ? "PMono" : "PSans"}"${options.cls ? ` class="${options.cls}"` : ""}>${esc(content)}</text>`;

const heading = (y: number, kicker: string, title: string) =>
  text(PAD, y, kicker.toUpperCase(), 15, { weight: 700, fill: C.soft, mono: true }) +
  text(PAD, y + 40, title, 38, { weight: 800 });

/** Flow runs that count, oldest first: the runs every speed figure here uses. */
const flowRuns = (runs: ReadonlyArray<PosterRun>) =>
  [...runs].reverse().filter((run) => run.mode === "flow" && run.counts && run.wpm !== null);

const median = (values: number[]) => {
  if (values.length === 0) return null;
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2
    ? (sorted[mid] as number)
    : ((sorted[mid - 1] as number) + (sorted[mid] as number)) / 2;
};

/** The newest run, big. */
function spotlight(
  y: number,
  now: Snapshot,
  latest: PosterRun | undefined,
  usual: number | null,
  timeZone: string,
) {
  const h = 230;
  let out = card(PAD, y, INNER, h, C.yolk, 8);
  if (!latest)
    return { svg: out + text(PAD + 36, y + 120, "No runs yet.", 40, { weight: 800 }), h };
  out += text(PAD + 36, y + 50, `LATEST RUN · ${modeName(latest.mode).toUpperCase()}`, 16, {
    weight: 700,
    mono: true,
  });
  out += text(PAD + 36, y + 80, longDate(latest.finishedAt, timeZone), 22, { weight: 600 });
  out += `<g class="pop">${text(PAD + 30, y + 196, latest.wpm === null ? "·" : n(latest.wpm), 118, { weight: 800 })}</g>`;
  const unitX = PAD + 36 + (latest.wpm === null ? 1 : String(n(latest.wpm)).length) * 64;
  out += text(unitX, y + 196, "wpm", 32, { weight: 700 });
  const facts: [string, string][] = [
    ["first try", latest.accuracyPercent === null ? "·" : `${n(latest.accuracyPercent, 1)}%`],
    ["seconds", latest.seconds === null ? "·" : n(latest.seconds)],
  ];
  if (latest.mode === "flow" && usual !== null && latest.wpm !== null) {
    const diff = latest.wpm - usual;
    facts.push(["vs last 10 median", `${diff > 0 ? "+" : ""}${n(diff)} (${n(usual)})`]);
  }
  if (now.flow.best !== null) facts.push(["Flow best", `${n(now.flow.best)}`]);
  facts.forEach(([label, value], i) => {
    const fx = PAD + 520 + (i % 2) * 190;
    const fy = y + 70 + Math.floor(i / 2) * 78;
    out += text(fx, fy, label.toUpperCase(), 13, { weight: 700, mono: true, fill: C.ink });
    out += text(fx, fy + 38, value, 32, { weight: 800, mono: true });
  });
  return { svg: out, h };
}

/** Flow speed run by run, with a running median, the best and the target. */
function speed(y: number, now: Snapshot, runs: ReadonlyArray<PosterRun>, timeZone: string) {
  const flow = flowRuns(runs).slice(-150);
  let out = heading(y, "Speed over time", "Flow, run by run");
  const top = y + 70;
  const h = 330;
  out += card(PAD, top, INNER, h);
  if (flow.length < 2) {
    return {
      svg: out + text(PAD + 30, top + 170, "Two Flow runs draw the line.", 26, { weight: 600 }),
      h: h + 70,
    };
  }
  const values = flow.map((run) => run.wpm as number);
  const target = now.targetWpm;
  const lo = Math.max(0, Math.floor((Math.min(...values, target) - 5) / 10) * 10);
  const hi = Math.ceil((Math.max(...values, target) + 5) / 10) * 10;
  const px = PAD + 70;
  const pw = INNER - 190;
  const py = top + 34;
  const ph = h - 84;
  const x = (i: number) => px + (i / (values.length - 1)) * pw;
  const yv = (v: number) => py + ph - ((v - lo) / (hi - lo)) * ph;
  for (let v = lo; v <= hi; v += 10) {
    out += `<line x1="${px}" x2="${px + pw}" y1="${yv(v)}" y2="${yv(v)}" stroke="${C.rule}" stroke-width="1.5"/>`;
    out += text(px - 14, yv(v) + 5, String(v), 14, { anchor: "end", mono: true, fill: C.soft });
  }
  // Target: a dashed line, labelled at its end.
  out += `<line x1="${px}" x2="${px + pw}" y1="${yv(target)}" y2="${yv(target)}" stroke="${C.ink}" stroke-width="2" stroke-dasharray="8 7"/>`;
  out += text(px + pw + 12, yv(target) + 5, `target ${target}`, 15, { weight: 700, mono: true });
  // Each run: a small dot.
  out += values
    .map(
      (v, i) =>
        `<circle cx="${n(x(i), 1)}" cy="${n(yv(v), 1)}" r="3.5" fill="${C.yolk}" opacity="0.9"/>`,
    )
    .join("");
  // Running median of the last 10 runs: the line that says where you are.
  const rolling = values.map((_, i) => median(values.slice(Math.max(0, i - 9), i + 1)) as number);
  const path = rolling.map((v, i) => `${i ? "L" : "M"}${n(x(i), 1)} ${n(yv(v), 1)}`).join(" ");
  out += `<path d="${path}" fill="none" stroke="${C.ink}" stroke-width="4" stroke-linejoin="round" stroke-linecap="round" pathLength="1" class="draw"/>`;
  out += text(
    px + pw + 12,
    yv(rolling[rolling.length - 1] as number) + 5,
    `median ${n(rolling[rolling.length - 1] as number)}`,
    15,
    {
      weight: 700,
      mono: true,
    },
  );
  // Best: ringed and named.
  const best = Math.max(...values);
  const bi = values.lastIndexOf(best);
  out += `<circle cx="${x(bi)}" cy="${yv(best)}" r="9" fill="${C.yolk}" stroke="${C.ink}" stroke-width="3"/>`;
  out += text(x(bi), yv(best) - 16, `best ${best}`, 15, {
    weight: 800,
    mono: true,
    anchor: "middle",
  });
  // Latest: an ink dot.
  out += `<circle cx="${x(values.length - 1)}" cy="${yv(values[values.length - 1] as number)}" r="7" fill="${C.ink}" class="pulse"/>`;
  const first = localParts(flow[0]?.finishedAt ?? "", timeZone).day;
  const last = localParts(flow[flow.length - 1]?.finishedAt ?? "", timeZone).day;
  out += text(px, py + ph + 30, shortDate(first), 14, { mono: true, fill: C.soft });
  out += text(px + pw, py + ph + 30, shortDate(last), 14, {
    mono: true,
    fill: C.soft,
    anchor: "end",
  });
  out += text(
    px + pw / 2,
    py + ph + 30,
    `${values.length} Flow runs · dots are runs, the line is the median of the last 10`,
    14,
    {
      fill: C.soft,
      anchor: "middle",
    },
  );
  return { svg: out, h: h + 70 };
}

/** A practice calendar, streaks and the hours you practise. */
function habits(y: number, runs: ReadonlyArray<PosterRun>, timeZone: string, today: string) {
  let out = heading(y, "Practice habits", "When you type");
  const top = y + 70;
  const h = 330;
  out += card(PAD, top, INNER, h);
  const minutes = new Map<string, number>();
  const hours = new Array<number>(24).fill(0);
  for (const run of runs) {
    const { day, hour } = localParts(run.finishedAt, timeZone);
    minutes.set(day, (minutes.get(day) ?? 0) + (run.seconds ?? 0) / 60);
    hours[hour] = (hours[hour] ?? 0) + 1;
  }
  // Weeks of days, Sunday first, ending this week: back to the first run,
  // at least 10 weeks and at most 18.
  const weekday = new Date(`${today}T12:00:00Z`).getUTCDay();
  const firstDay = [...minutes.keys()].sort()[0] ?? today;
  const span = Math.round(
    (Date.parse(`${today}T12:00:00Z`) - Date.parse(`${firstDay}T12:00:00Z`)) / 864e5,
  );
  const WEEKS = Math.max(10, Math.min(18, Math.ceil((span + weekday + 1) / 7) + 1));
  const start = addDays(today, -(WEEKS - 1) * 7 - weekday);
  const gap = 4;
  const cell = Math.min(24, Math.floor(380 / WEEKS) - gap);
  const gx = PAD + 34;
  const gy = top + 52;
  out += text(gx, top + 36, "MINUTES A DAY", 13, { weight: 700, mono: true, fill: C.soft });
  const max = Math.max(1, ...minutes.values());
  for (let w = 0; w < WEEKS; w++) {
    for (let d = 0; d < 7; d++) {
      const day = addDays(start, w * 7 + d);
      if (day > today) continue;
      const m = minutes.get(day) ?? 0;
      const step = m === 0 ? 0 : Math.min(4, 1 + Math.floor((m / max) * 3.999));
      out += `<rect x="${gx + w * (cell + gap)}" y="${gy + d * (cell + gap)}" width="${cell}" height="${cell}" rx="4" fill="${C.heat[step]}"${
        day === today ? ` stroke="${C.ink}" stroke-width="2"` : ""
      } class="cell" style="animation-delay:${(w * 7 + d) * 6}ms"/>`;
    }
  }
  const gridBottom = gy + 7 * (cell + gap);
  out += text(gx, gridBottom + 22, shortDate(start), 13, { mono: true, fill: C.soft });
  out += text(gx + WEEKS * (cell + gap) - gap, gridBottom + 22, "today", 13, {
    mono: true,
    fill: C.soft,
    anchor: "end",
  });
  // Legend for the scale: less to more.
  const lx = gx;
  const ly = gridBottom + 40;
  out += text(lx, ly + 13, "less", 13, { mono: true, fill: C.soft });
  C.heat.forEach((fill, i) => {
    out += `<rect x="${lx + 40 + i * 21}" y="${ly}" width="17" height="17" rx="4" fill="${fill}"/>`;
  });
  out += text(lx + 40 + 5 * 21 + 4, ly + 13, `more (up to ${n(max)} min)`, 13, {
    mono: true,
    fill: C.soft,
  });

  // Streaks.
  const practised = [...minutes.keys()].sort();
  const set = new Set(practised);
  let current = 0;
  for (let day = set.has(today) ? today : addDays(today, -1); set.has(day); day = addDays(day, -1))
    current++;
  let longest = 0;
  let run = 0;
  let previous = "";
  for (const day of practised) {
    run = previous && addDays(previous, 1) === day ? run + 1 : 1;
    longest = Math.max(longest, run);
    previous = day;
  }
  const sx = PAD + 470;
  const stats: [string, string][] = [
    ["day streak", String(current)],
    ["longest", String(longest)],
    ["days typed", String(practised.length)],
  ];
  stats.forEach(([label, value], i) => {
    const x = sx + i * 145;
    out += text(x, top + 92, value, 52, { weight: 800, mono: true });
    out += text(x, top + 118, label.toUpperCase(), 13, { weight: 700, mono: true, fill: C.soft });
  });
  // Hour of day.
  const hx = sx;
  const hy = top + 160;
  const hw = INNER - (sx - PAD) - 40;
  const hh = 100;
  out += text(hx, hy, "RUNS BY HOUR", 13, { weight: 700, mono: true, fill: C.soft });
  const hmax = Math.max(1, ...hours);
  const bw = hw / 24;
  hours.forEach((count, hour) => {
    const bh = count === 0 ? 0 : Math.max(4, (count / hmax) * hh);
    if (bh > 0) {
      out += `<rect x="${n(hx + hour * bw + 1, 1)}" y="${n(hy + 14 + hh - bh, 1)}" width="${n(bw - 3, 1)}" height="${n(bh, 1)}" rx="3" fill="${C.ink}" class="grow" style="animation-delay:${hour * 25}ms"/>`;
    }
  });
  out += `<line x1="${hx}" x2="${hx + hw}" y1="${hy + 14 + hh}" y2="${hy + 14 + hh}" stroke="${C.ink}" stroke-width="2"/>`;
  [0, 6, 12, 18].forEach((hour) => {
    const label =
      hour === 0 ? "12am" : hour === 12 ? "12pm" : hour < 12 ? `${hour}am` : `${hour - 12}pm`;
    out += text(hx + hour * bw, hy + hh + 36, label, 13, { mono: true, fill: C.soft });
  });
  return { svg: out, h: h + 70 };
}

/** How the model's predictions have improved, and each habit's effect now and at the start. */
function model(y: number, snapshots: ReadonlyArray<Snapshot>, timeZone: string) {
  const now = snapshots[snapshots.length - 1] as Snapshot;
  let out = heading(y, "The model learning you", "Better than your averages");
  const top = y + 70;
  const ready = snapshots.filter((s) => s.model.ready);
  const first = ready[0];
  const chartH = 260;
  out += card(PAD, top, INNER, chartH);
  if (!now.model.ready) {
    out += text(PAD + 30, top + 120, `Learned from ${now.model.keysLearnedFrom} keys.`, 28, {
      weight: 700,
    });
    out += text(
      PAD + 30,
      top + 160,
      "It shows nothing until it predicts better than your own averages.",
      20,
      {
        fill: C.soft,
      },
    );
    return { svg: out, h: chartH + 70 };
  }
  // Two big numbers on the left; the lines on the right.
  out += `<rect x="${PAD + 30}" y="${top + 44}" width="14" height="14" rx="4" fill="${C.slips}"/>`;
  out += text(PAD + 52, top + 56, "SLIP PREDICTIONS", 13, { weight: 700, mono: true });
  out += text(PAD + 30, top + 108, `${n(now.model.beatsAverageAtSlipsBy, 1)}%`, 52, {
    weight: 800,
    mono: true,
  });
  out += `<rect x="${PAD + 30}" y="${top + 144}" width="14" height="14" rx="4" fill="${C.times}"/>`;
  out += text(PAD + 52, top + 156, "KEY TIME PREDICTIONS", 13, { weight: 700, mono: true });
  out += text(PAD + 30, top + 208, `${n(now.model.beatsAverageAtTimingBy, 1)}%`, 52, {
    weight: 800,
    mono: true,
  });
  out += text(
    PAD + 30,
    top + 240,
    `better than your averages, from ${now.model.keysLearnedFrom.toLocaleString("en-US")} keys`,
    14,
    {
      fill: C.soft,
    },
  );
  const px = PAD + 360;
  const pw = INNER - 360 - 150;
  const py = top + 40;
  const ph = chartH - 90;
  if (ready.length < 2) {
    out += text(px, py + ph / 2, "This chart fills in run by run,", 20, { weight: 600 });
    out += text(
      px,
      py + ph / 2 + 28,
      `from ${first ? shortDate(localParts(first.at, timeZone).day) : "today"} on.`,
      20,
      {
        weight: 600,
      },
    );
  } else {
    const series = [
      { values: ready.map((s) => s.model.beatsAverageAtSlipsBy), color: C.slips, label: "slips" },
      {
        values: ready.map((s) => s.model.beatsAverageAtTimingBy),
        color: C.times,
        label: "key times",
      },
    ];
    const all = series.flatMap((s) => s.values);
    const lo = Math.min(0, Math.floor(Math.min(...all) / 5) * 5);
    const hi = Math.ceil((Math.max(...all) + 1) / 5) * 5;
    const x = (i: number) => px + (i / (ready.length - 1)) * pw;
    const yv = (v: number) => py + ph - ((v - lo) / (hi - lo || 1)) * ph;
    for (let v = lo; v <= hi; v += 5) {
      out += `<line x1="${px}" x2="${px + pw}" y1="${yv(v)}" y2="${yv(v)}" stroke="${C.rule}" stroke-width="1.5"/>`;
      out += text(px - 10, yv(v) + 5, `${v}%`, 13, { anchor: "end", mono: true, fill: C.soft });
    }
    const ends: { y: number; label: string; color: string }[] = [];
    for (const s of series) {
      const d = s.values.map((v, i) => `${i ? "L" : "M"}${n(x(i), 1)} ${n(yv(v), 1)}`).join(" ");
      out += `<path d="${d}" fill="none" stroke="${s.color}" stroke-width="3.5" stroke-linejoin="round" stroke-linecap="round" pathLength="1" class="draw"/>`;
      ends.push({ y: yv(s.values[s.values.length - 1] as number), label: s.label, color: s.color });
    }
    // Direct labels at the ends, pushed apart if they would touch.
    ends.sort((a, b) => a.y - b.y);
    if (ends.length === 2 && (ends[1] as { y: number }).y - (ends[0] as { y: number }).y < 20) {
      (ends[0] as { y: number }).y -= 10;
      (ends[1] as { y: number }).y += 10;
    }
    for (const end of ends) {
      out += `<circle cx="${px + pw + 14}" cy="${end.y}" r="5" fill="${end.color}"/>`;
      out += text(px + pw + 26, end.y + 5, end.label, 15, { weight: 700, mono: true });
    }
    out += text(
      px,
      py + ph + 30,
      shortDate(localParts((ready[0] as Snapshot).at, timeZone).day),
      13,
      { mono: true, fill: C.soft },
    );
    out += text(px + pw, py + ph + 30, `${ready.length} snapshots`, 13, {
      mono: true,
      fill: C.soft,
      anchor: "end",
    });
  }

  // Habits: how much each one multiplies slip chance and key time, now and at the start.
  const listTop = top + chartH + 40;
  const shown = [...now.model.habits]
    .sort(
      (a, b) =>
        Math.max(Math.abs(Math.log(b.slipChanceTimes)), Math.abs(Math.log(b.timePerKeyTimes))) -
        Math.max(Math.abs(Math.log(a.slipChanceTimes)), Math.abs(Math.log(a.timePerKeyTimes))),
    )
    .slice(0, 7);
  const rowH = 58;
  const listH = 70 + shown.length * rowH;
  out += card(PAD, listTop, INNER, listH);
  const nameW = 330;
  const slipX = PAD + 30 + nameW + 60; // right edge of the slip number
  const timeX = slipX + 90; // right edge of the time number
  const ax = timeX + 150; // where 1x, no effect, sits
  const span = 105; // pixels for a doubling or a halving
  out += text(PAD + 30, listTop + 40, "WHAT EACH HABIT DOES", 13, { weight: 700, mono: true });
  out += `<rect x="${slipX - 74}" y="${listTop + 29}" width="12" height="12" rx="3" fill="${C.slips}"/>`;
  out += text(slipX, listTop + 40, "x slip", 13, { weight: 700, mono: true, anchor: "end" });
  out += `<rect x="${timeX - 74}" y="${listTop + 29}" width="12" height="12" rx="3" fill="${C.times}"/>`;
  out += text(timeX, listTop + 40, "x time", 13, { weight: 700, mono: true, anchor: "end" });
  out += text(
    W - PAD - 30,
    listTop + 40,
    first && first !== now ? `vs ${shortDate(localParts(first.at, timeZone).day)}` : "",
    13,
    {
      weight: 700,
      mono: true,
      anchor: "end",
      fill: C.soft,
    },
  );
  shown.forEach((habit, i) => {
    const ry = listTop + 70 + i * rowH;
    const name = habit.habit.length > 40 ? `${habit.habit.slice(0, 39)}…` : habit.habit;
    out += text(PAD + 30, ry + 6, name, 15, { weight: 600 });
    out += text(slipX, ry + 6, habit.slipChanceTimes.toFixed(2), 15, {
      weight: 700,
      mono: true,
      anchor: "end",
    });
    out += text(timeX, ry + 6, habit.timePerKeyTimes.toFixed(2), 15, {
      weight: 700,
      mono: true,
      anchor: "end",
    });
    const bar = (value: number, color: string, dy: number) => {
      const len = Math.max(-span, Math.min(span, Math.log2(value) * span));
      const x0 = len >= 0 ? ax : ax + len;
      return `<rect x="${n(x0, 1)}" y="${ry - 14 + dy}" width="${n(Math.max(2, Math.abs(len)), 1)}" height="10" rx="4" fill="${color}" class="grow-x" style="animation-delay:${i * 60}ms"/>`;
    };
    out += bar(habit.slipChanceTimes, C.slips, 0);
    out += bar(habit.timePerKeyTimes, C.times, 13);
    const was = first?.model.habits.find((h) => h.habit === habit.habit);
    if (was && first !== now) {
      // Compare the habit's bigger effect, whichever side it is on.
      const size = (h: { slipChanceTimes: number; timePerKeyTimes: number }) =>
        Math.max(Math.abs(Math.log2(h.slipChanceTimes)), Math.abs(Math.log2(h.timePerKeyTimes)));
      const d = size(habit) - size(was);
      out += text(
        W - PAD - 30,
        ry + 6,
        Math.abs(d) < 0.05 ? "about the same" : d > 0 ? "stronger" : "weaker",
        14,
        {
          mono: true,
          anchor: "end",
          fill: C.soft,
        },
      );
    }
  });
  out += `<line x1="${ax}" x2="${ax}" y1="${listTop + 52}" y2="${listTop + listH - 14}" stroke="${C.ink}" stroke-width="2"/>`;
  out += text(
    ax,
    listTop + listH + 22,
    "1x = no effect · bars: right more, left less, to 2x or 0.5x",
    13,
    {
      mono: true,
      anchor: "middle",
      fill: C.soft,
    },
  );
  return { svg: out, h: chartH + 40 + listH + 90 };
}

/** Totals along the bottom. */
function totals(y: number, now: Snapshot) {
  let out = heading(y, "So far", "Everything you've typed");
  const top = y + 70;
  const items: [string, string][] = [
    ["runs", String(now.runs)],
    ["minutes", String(Math.round(now.minutesTyping))],
    ["keys", now.keysTyped.toLocaleString("en-US")],
    ["accuracy, last 20", now.accuracyOfLast20 === null ? "·" : `${n(now.accuracyOfLast20, 1)}%`],
  ];
  const w = (INNER - 3 * 20) / 4;
  items.forEach(([label, value], i) => {
    const x = PAD + i * (w + 20);
    out += card(x, top, w, 120, i === 0 ? C.yolk : C.raised, 5);
    out += text(x + 22, top + 66, value, 40, { weight: 800, mono: true });
    out += text(x + 22, top + 98, label.toUpperCase(), 13, { weight: 700, mono: true });
  });
  const modes = Object.entries(now.runsByMode)
    .map(([mode, count]) => `${modeName(mode)} ${count}`)
    .join(" · ");
  const learn = now.learn.started
    ? `Learn: ${now.learn.keysLearned} of ${now.learn.keysInPlay} keys learned${now.learn.nextKey ? `, next ${now.learn.nextKey}` : ""}`
    : "Learn: not started";
  out += text(PAD, top + 166, `${modes}   ·   ${learn}`, 16, { weight: 600, fill: C.soft });
  return { svg: out, h: 70 + 120 + 70 };
}

/**
 * The whole poster. `today` is the typist's calendar day, for the calendar
 * and streaks.
 */
export function poster(
  snapshots: ReadonlyArray<Snapshot>,
  runs: ReadonlyArray<PosterRun>,
  timeZone: string,
  today: string = localParts(new Date().toISOString(), timeZone).day,
): string {
  const now = snapshots[snapshots.length - 1];
  if (!now) throw new Error("poster needs at least one snapshot");
  let y = 40;
  let body = "";
  body += text(PAD, y + 34, "PECKLESS", 18, { weight: 800, mono: true });
  body += text(PAD, y + 104, "Progress", 76, { weight: 800 });
  const recent = flowRuns(runs)
    .slice(-10)
    .map((run) => run.wpm as number);
  const usual = median(recent);
  const sunX = W - PAD - 70;
  body += `<g class="sun"><circle cx="${sunX + 5}" cy="${y + 75}" r="64" fill="${C.ink}"/><circle cx="${sunX}" cy="${y + 70}" r="64" fill="${C.yolk}" stroke="${C.ink}" stroke-width="3"/>`;
  body += text(sunX, y + 82, usual === null ? "·" : n(usual), 44, {
    weight: 800,
    mono: true,
    anchor: "middle",
  });
  body += text(sunX, y + 104, "FLOW, LAST 10", 10, { weight: 700, mono: true, anchor: "middle" });
  body += `</g>`;
  body += text(sunX - 90, y + 150, `updated ${longDate(now.at, timeZone)}`, 14, {
    mono: true,
    anchor: "end",
    fill: C.soft,
  });
  y += 170;
  const sections = [
    (top: number) => spotlight(top, now, runs[0], usual, timeZone),
    (top: number) => speed(top, now, runs, timeZone),
    (top: number) => habits(top, runs, timeZone, today),
    (top: number) => model(top, snapshots, timeZone),
    (top: number) => totals(top, now),
  ];
  for (const section of sections) {
    const { svg, h } = section(y);
    body += `<g>${svg}</g>`;
    y += h + 50;
  }
  const height = y;
  const latest = runs[0];
  const title = latest
    ? `Peckless progress. Latest run: ${modeName(latest.mode)}${latest.wpm === null ? "" : `, ${latest.wpm} wpm`}.`
    : "Peckless progress.";
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${height}" width="${W}" height="${height}" role="img" aria-labelledby="t">
<title id="t">${esc(title)}</title>
<style>
@font-face{font-family:PSans;src:url(data:font/woff2;base64,${SANS}) format("woff2");font-weight:200 800}
@font-face{font-family:PMono;src:url(data:font/woff2;base64,${MONO}) format("woff2");font-weight:200 800}
.draw{stroke-dasharray:1;stroke-dashoffset:1;animation:draw 1.6s ease-out .2s forwards}
.cell{opacity:0;animation:fade .5s ease-out forwards}
.grow{transform-box:fill-box;transform-origin:bottom;transform:scaleY(0);animation:grow .6s ease-out forwards}
.grow-x{transform-box:fill-box;transform-origin:left;transform:scaleX(0);animation:grow-x .7s ease-out forwards}
.pop{transform-box:fill-box;transform-origin:center;animation:pop .6s cubic-bezier(.2,1.6,.4,1) both}
.pulse{transform-box:fill-box;transform-origin:center;animation:pulse 2.4s ease-in-out 1.8s infinite}
.sun{transform-box:fill-box;transform-origin:center;animation:pop .8s cubic-bezier(.2,1.6,.4,1) both}
@keyframes draw{to{stroke-dashoffset:0}}
@keyframes fade{to{opacity:1}}
@keyframes grow{to{transform:scaleY(1)}}
@keyframes grow-x{to{transform:scaleX(1)}}
@keyframes pop{from{transform:scale(.6);opacity:0}to{transform:scale(1);opacity:1}}
@keyframes pulse{0%,100%{transform:scale(1)}50%{transform:scale(1.5)}}
@media (prefers-reduced-motion:reduce){*{animation:none!important}.draw{stroke-dashoffset:0}.cell{opacity:1}.grow,.grow-x{transform:none}}
</style>
<rect width="${W}" height="${height}" rx="32" fill="${C.paper}"/>
${body}
</svg>
`;
}
