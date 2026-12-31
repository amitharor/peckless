# Design

How Peckless looks and why. Read this before you touch a screen. If a change
needs to break one of these rules, change the rule here in the same pull
request, so this file and the app never disagree.

## The look

Warm paper, dark ink, and one yellow we call yolk. While you type, the page
goes quiet and the text is the loudest thing on screen. Yolk only ever marks
one thing at a time: where you are, the choice that's on, or the button you
probably want next.

## What we do that other typing sites don't

Keep these in mind on every screen. They're the reason the app exists.

- Numbers come with their reason. A weak key tells you how many tries and
  slips made it weak. A forecast says "at your current rate" because that's
  all it knows.
- Settings show you their effect before you leave them. One line types
  itself, pinned beside the four groups that shape a run, with every choice
  applied at once: caret, size, clock, live numbers, pace caret, sounds and
  what a slip does. It names the last choice made, so the change is easy to
  spot. One preview, never a copy per section.
- The pace caret on Best is a ghost of your best run at that length, not a
  steady line: it moves as that run moved, second by second, so you race
  the real thing, fast start and slow patch included. Each run keeps the
  correct characters at the end of every second for this. With no such
  record yet, Best is a steady caret at your best speed.
- A run that beats one of your records says so on the result, in yolk,
  with the old value beside the new one. A first run sets records without
  a fanfare and a tie keeps the old record, so the moment only comes when
  it's earned.
- Problem words compare each word with the other words of the run it was
  typed in, so a tired evening doesn't make everything look slow, and say
  "30% slower" rather than a speed that would mean different things in
  Flow and Drill. One button turns the list into a drill.
- This week is the one card that stays ink in both themes, because it is
  also an image: Save as image draws the same card at 1200 by 675 in the
  app's own fonts, and shares it where the device can. The
  target sits against your own runs, the guide walks a word on a keyboard,
  and you can hear the metronome and the key sounds. A search narrows the
  page to one setting.
- A run is shown as what happened, not just a total: the speed line with
  your slips on it first, then the numbers, then what to practice.
- Calm while typing, lively in between. Flow, Code and Drill hide almost
  everything while a run is going. Learn celebrates each screen.
- Per key data goes on a picture of the keyboard, so a slow corner looks
  like a slow hand.
- The Film page shows the app in half a minute to someone who has never
  typed here. It should not look like a video dropped onto a page. The
  footage has no frame and no words burned in; its dotted paper lines up
  with the page's, and its edges fade into it. Title cards turn the whole
  page dark, numbers slide in as a slab over the footage, and all of that
  text is the page's own, timed from the video's clock. It plays muted
  with Pause, Sound and Skip in the corners. The last card becomes the
  page: the header comes back and there is a button to start typing. With
  reduced motion it opens on that last card.

## Colors and type

Colors live in `apps/web/src/styles/tokens.css`. Don't put a hex code in a
component. The one exception is the dark ink used on top of yolk
(`#1b1530`), because it has to stay dark in both themes.

| Token            | What it's for                                    |
| ---------------- | ------------------------------------------------ |
| `--paper`        | The page                                         |
| `--paper-raised` | The one surface that holds related things        |
| `--ink`          | Text, and the speed line of a run                |
| `--ink-soft`     | Labels and secondary text (4.5:1 or better)      |
| `--pending`      | Text you haven't typed yet                       |
| `--yolk`         | The accent: current, chosen, primary             |
| `--error`        | A slip, always with a shape too (wavy line, dot) |
| `--fixed`        | Corrected, saved, synced                         |
| `--rule`         | Thin lines between things on one surface         |

We use two fonts. Bricolage Grotesque for the interface, and Atkinson
Hyperlegible Mono for anything you type and for key names. Nothing goes
below 15 px. Body text is 18 px.

| Used for      | Size                       | Weight             |
| ------------- | -------------------------- | ------------------ |
| Big result    | `clamp(5.5rem, …, 9.5rem)` | 800, tight spacing |
| Page title    | 64 px                      | 800, tight spacing |
| Section title | 32 px                      | 800                |
| Row title     | 20 to 24 px                | 800                |
| Body          | 18 px                      | 400                |
| Label         | 15 to 16 px                | 400 to 700         |

Spacing goes up in steps of 8 px. Sections sit about 44 px apart with a thin
line between them. Content tops out at 1180 px wide.

## Things that keep going wrong

We've made each of these mistakes at least once.

- Separate boxes for every number. Put related numbers on one surface with
  thin lines between them.
- Labels that wrap onto two lines. Use `white-space: nowrap` and change the
  layout if it doesn't fit.
- Numbers that don't line up. Use `font-variant-numeric: tabular-nums`.
- Two yellow buttons fighting. Each surface gets one primary button; the
  rest are outlined or plain links.
- Cramped panels. Controls are at least 48 px tall and rows at least 72 px.
  If a panel feels tight, make it a page. That's why Settings and Account
  are pages now.
- Decoration that looks generated: gradient backgrounds, a colored bar down
  the left edge of a box, emoji, glows, frosted glass. None of it in the
  content. Glass has one place, below.
- Showing an error by color alone. Add a wavy line or a dot.
- Copy. Plain words, sentence case, digits for numbers, no dashes. Say what
  happened and what to do about it.

## Liquid Glass: the controls layer only

Peckless follows Apple's [Liquid Glass](https://developer.apple.com/documentation/technologyoverviews/liquid-glass)
guidance. Glass is a separate layer for controls and navigation that floats
above the content; the content itself (cards, charts, the typing text) keeps
the paper, ink and yolk and never wears glass.

- **Where it is.** The phone app's toolbar group (Settings and your
  account), its tab bar, the Close symbol on a sheet, and a run's Close,
  modes and Restart; on a computer, the header's three groups (the modes,
  the pages, your account), which stay at the top as a long page scrolls
  wherever the header fits on one row.
  Nowhere else, and never glass on glass.
- **One recipe** (`styles/tokens.css`): `--glass` (translucent paper),
  `--glass-filter` (a blur that also lifts brightness and saturation, the
  regular variant), `--glass-rim` (a hairline catching the light),
  `--glass-shadow`, and `--glass-edge`. Each has a dark mode value.
- **Grouping.** Related controls share one piece of glass, at most three
  groups to a bar. Symbols and words never share a group: the modes are
  words, so they are a group of their own. Symbols sit on the glass without
  borders of their own, and each has an accessible name.
- **Selection** is a neutral platter (`--glass-platter`) with a tinted
  symbol and label (`--glass-tint`, a yolk deep enough to read at 4.5:1).
  Color on glass is for the one primary action alone, such as an armed
  Restart.
- **Shapes are concentric:** capsules inside capsules with even padding,
  and circles for single symbols.
- **Scroll edge effect.** Where content passes under a bar it fades and
  blurs into the paper, so the controls stay readable over anything.
- **Pressed,** a control swells slightly like a lens.
- **Accessibility.** Reduce Transparency and Increase Contrast turn the
  glass solid (Increase Contrast also draws its edge in ink), Reduce Motion
  stops every animation, and Windows' forced colors draws each edge.

## Pieces to reuse

Each of these exists once in the code. Use it instead of restyling a copy.

| Piece          | What it is                                           | Where                                    |
| -------------- | ---------------------------------------------------- | ---------------------------------------- |
| Strip          | Up to five numbers on one surface, split by lines    | `practice/Results.module.css` `.strip`   |
| Card with rows | One surface, one row per choice, action on the right | `practice/Results.module.css` `.card`    |
| Run chart      | Speed so far, raw each second, slips, best dashed    | `practice/RunChart.tsx`                  |
| Key map        | Data drawn on the keyboard's shape                   | `menu/KeySpeeds.tsx`                     |
| Pill choices   | Two to four options in one pill                      | `page/Segmented.tsx`                     |
| Tiles          | Things you own, with an add tile last                | `account/AccountPage.module.css` `.tile` |
| Buttons        | Yolk primary, outlined quiet, plain link             | `practice/Results.module.css`            |
| Chip           | A key or pair in mono on yolk                        | `.chip`                                  |
| Long page      | Title, numbered index, sections of words and picture | `page/Page.tsx`                          |
| Labelled bars  | Label, bar, value written beside it, optional tick   | `stats/charts.tsx` `Bars`                |
| Habit bars     | A bar each way from a centre line, optional tick     | `stats/pieces.tsx` `HabitBars`           |
| Columns        | Vertical bars, value on top, name under              | `stats/charts.tsx` `Columns`             |
| Plot           | Axes in ink, dots in yolk, the fitted line in ink    | `stats/charts.tsx` `Frame` and its users |
| Number strip   | Numbers in a row on one surface, each with context   | `stats/pieces.tsx` `Strip`               |
| Not yet        | Dashed area saying how much more data a chart needs  | `stats/pieces.tsx` `Empty`, `Needs`      |
| Motion         | Once, on scroll, landing on the real value           | `stats/motion.tsx`                       |

## Starting a new screen

**A result or summary:** the big number with its unit and at most one tag,
then the evidence (a line or chart), one strip of the other numbers, one
sentence of advice, one card of next steps, and a footer with whether it's
saved and how to go again.

**A settings style page:** a title and one line saying what it's for, a
numbered list of sections on the left, and for each section a short title,
one sentence, the control, and on the right a preview of what it changes.

**A report** (Stats): the long page again, but each section opens with
the finding as one sentence with its numbers in yolk, then what to do about
it, then the chart. If there isn't enough data, say how much more is needed
instead of drawing a chart from three points. Charts write their own values;
don't make anyone hover to read a number. A finding that could be noise says how
sure it is (a margin, an interval, a correlation) and stays quiet when the
noise wins. One dark panel per page at most, for the thing to do next.

Stats moves, once, as you reach it, so the page feels like your typing
being played back rather than a printout. Progress replays every run from
the first with a pen that carries its speed and date, and flags the run
where your average of 10 first reached each new ten. Bars grow, dots pop,
lines draw, calendar squares ripple in week by week, keys drop and fill,
numbers count up. Every animation ends on the real value and the real
value is in the page from the start for anyone reading it without sight.
With reduced motion on, it's all simply there. The tools are in
`stats/motion.tsx`: a mark opts in with a class and its place in line.

Some charts exist to make you want to look: Then and now races your first
ten runs against your last ten over the same words in real time; the day
is a 24 hour clock, one slice an hour; the hands chart puts each finger's
keys side by side, pinkies outside; Records pins your fastest, cleanest and
steadiest runs, best day and longest streak to one shared time line, so you
see when each was set, and marks the ones set in the last 7 days. Touch
typing comes first, because learning it is the point: the 26 letters in
the order Learn teaches them, filled as far as each has come, and every
lesson with a letter above the one where each key arrived. They follow the same rules as the
rest: real numbers only, the scale said out loud when it doesn't start at
zero, and nothing claimed from too few runs.

**A list of things you own** (devices, assistants): tiles, each with an
icon, a name, one line of detail and one link. Adding a new one is the last
tile, drawn dashed.

**On a touch screen** (`phone/PhoneApp.tsx`): an app, not a smaller page,
laid out the way Apple asks for iPhone Duo. A large title, a glass toolbar
group, and a glass tab bar for Today, Progress, Weak spots and Runs:
floating along the bottom of a phone, at the top of a tablet, and standing
on the trailing edge of a short or sideways screen. Two panes split at the
hinge on a wide screen; Settings and Account as sheets with a Close symbol.
The tabs reuse the Stats sections rather than restyled copies. Typing opens
only after a hardware keyboard is proved, from one card on Today with the
modes as tiles and one ink button. Nothing on the phone is hover only; tab
labels are 12 px as iOS draws them (11 px on the narrowest phones) and the
rest of its own text is 14 px or more. See [phones and tablets](mobile.md).

**Anything destructive:** at the bottom of the page in its own tinted area,
with what will happen written right next to the button.

## Before you merge

- [ ] It follows this file, or this file changes in the same pull request.
- [ ] You looked at it in light and dark, at 1440 px and at 390 px, and
      nothing spills sideways.
- [ ] Text contrast is 4.5:1 or better.
- [ ] If a screen or clip in the README changed, you ran `pnpm capture`.

Mockups, including the ones we didn't build, are on the Peckless Mockups
design canvas.
