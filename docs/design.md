# Peckless design system

The rules every screen follows, so the app reads as one thing made on
purpose. A new screen starts from a template below; a change that breaks a
rule changes this file first, in the same pull request.

## The idea: ink and yolk

Warm paper, deep ink and one loud yolk accent. The page is quiet so the
text being typed is the loudest thing on it. Yolk marks exactly one thing at
a time: where you are, what to do next, or the choice that is on.

## What makes it Peckless, not another typing site

These are product rules as much as visual ones. Each screen should show at
least one.

1. **Every number shows its evidence.** A weak key says how many tries and
   slips made it weak. A forecast says "at your current rate". Nothing is a
   score without a reason.
2. **Every choice previews its effect.** A setting shows what changes before
   you leave it: the theme on a sample line, the target speed against your
   own runs, the guide on a real keyboard, the metronome you can hear.
3. **A run is a story, not a total.** Results show the run as a line with
   the slips on it, then the numbers, then one card of what to do next.
4. **Calm while typing, lively between.** Flow, Code and Drill fade
   everything but the text while you type. Learn rewards each screen.
5. **The keyboard is the map.** Key data is drawn on the keyboard's own
   shape, so a slow region reads as a slow hand.

## Tokens

All colors come from `apps/web/src/styles/tokens.css`. Never write a hex in
a component except the fixed ink on yolk (`#1b1530`), which stays dark in
both themes.

| Token            | Use                                                      |
| ---------------- | -------------------------------------------------------- |
| `--paper`        | The page                                                 |
| `--paper-raised` | The one surface that groups related things               |
| `--ink`          | Text and the speed line                                  |
| `--ink-soft`     | Labels and secondary text; at least 4.5:1 on both papers |
| `--pending`      | Text not typed yet                                       |
| `--yolk`         | The single accent: current, chosen, primary              |
| `--error`        | A slip; always paired with a shape (wavy line, dot)      |
| `--fixed`        | Corrected, saved, synced                                 |
| `--rule`         | Hairlines between items on one surface                   |

Type: Bricolage Grotesque for the interface, Atkinson Hyperlegible Mono for
anything typed and for key names. Nothing is set below 15 px; body text is
18 px.

| Role          | Size                       | Weight              |
| ------------- | -------------------------- | ------------------- |
| Hero number   | `clamp(5.5rem, …, 9.5rem)` | 800, tight tracking |
| Page title    | 64 px                      | 800, tight tracking |
| Section title | 32 px                      | 800                 |
| Row title     | 22 to 24 px                | 800                 |
| Body          | 18 px                      | 400                 |
| Label         | 15 to 16 px                | 400 to 700          |

Spacing comes in 8 px steps. Sections are 44 px apart, separated by a
hairline. Content is at most 1180 px wide with 48 px gutters on desktop.

## Rules that are easy to break

- **No isolated boxes.** Related numbers sit on one surface, divided by
  hairlines (a strip). Never a grid of separate bordered cards.
- **No wrapping labels.** Labels, button text and short values use
  `white-space: nowrap`. If it does not fit, the layout changes, not the
  line count.
- **Digits line up.** Anything with numbers uses `font-variant-numeric:
  tabular-nums`.
- **One primary action per surface.** Yolk fill for it; everything else is
  a quiet outline or a text link.
- **Nothing cramped.** Controls are at least 48 px tall, rows at least 72 px.
  When a panel feels tight, it becomes a page.
- **No AI tropes:** no gradient washes, no left border callouts, no emoji,
  no glows, no glassmorphism.
- **Errors never rely on color alone:** a wavy underline or a dot as well.
- **Copy:** plain words, sentence case, no dashes of any kind, numbers as
  digits. Say what happened and what to do next.

## Patterns

Each pattern exists once in code. Reuse it; do not restyle it locally.

| Pattern      | What it is                                               | Lives in                    |
| ------------ | -------------------------------------------------------- | --------------------------- |
| Strip        | Up to five numbers on one surface, split by hairlines    | `Results.module.css .strip` |
| Card of rows | One surface, one row per choice, the action on the right | `Results.module.css .card`  |
| Speed line   | A run as a line, slips as dots, average dashed           | `SpeedLine.tsx`             |
| Key map      | Per key data drawn on the keyboard's shape               | `KeySpeeds.tsx`             |
| Segmented    | Two to four exclusive choices in one pill                | `Menu.module.css .choice`   |
| Buttons      | `primary` (yolk), `quiet` (outline), text link           | `Results.module.css`        |
| Chip         | A key or pair name in mono on yolk                       | `.chip`                     |

## Templates

**A results or summary screen:** hero number with its unit and one tag;
the evidence (line or chart); one strip of supporting numbers; one sentence
of advice; one card of next steps; a footer with save state and the way to
go again.

**A settings page:** title and one line of what the page is for; a
numbered index on the left; each section is a numbered title, one sentence,
its control, and a preview of the effect on the right.

**A list of things the typist owns** (devices, assistants): tiles on the
raised surface, each with an icon, a title, one line of detail and one text
link; the add action is the last tile, dashed.

**A destructive action:** in its own tinted zone at the end of the page,
with the consequence written out beside the button.

## Before merging a change to the interface

- [ ] Follows the rules above, or this file changes in the same PR.
- [ ] Checked in light and dark, at 1440 px and 390 px, with no overflow.
- [ ] Text contrast at least 4.5:1.
- [ ] README screenshots regenerated with `pnpm capture` if any captured
      screen changed.

The canvas of mockups, including options not built, is in the project's
Claude Design file.
