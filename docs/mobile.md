# Phones and tablets

On a touch screen Peckless is a different app: a place to look at your
typing, with typing itself opening only once a hardware keyboard has proved
it is there. A computer never loads any of it.

## Which app you get

`(pointer: coarse)` decides: a phone, the Duo folded or open, or a tablet
gets the phone app (`phone/PhoneApp.tsx`), whatever its width. A laptop with
a touch screen still reports its trackpad and keeps the desktop app, and a
desktop window of any width stays the desktop app. The phone app is its own
chunk, loaded only on a touch screen.

## The tabs

| Tab        | Address       | What it holds                                                                |
| ---------- | ------------- | ---------------------------------------------------------------------------- |
| Today      | `/`           | The keyboard card, your usual speed with its margin, next gains, this week   |
| Progress   | `/progress`   | Records, progress, then and now, activity, spread, time of day, stamina      |
| Weak spots | `/weak-spots` | Key speeds, letter pairs, problem words, habits, slips, rhythm, the tradeoff |
| Runs       | `/runs`       | The Learn course and every run, each a row that opens to its details         |

Each tab is the same section of Stats as on a computer, so a number never
means one thing on the phone and another on the desktop. Settings and
Account open as full screen sheets with Done. Opened on a computer, the tab
addresses land on Stats; `/stats` on a phone lands on Progress.

## Typing needs a hardware keyboard

Peckless trains fingers on real keys. Thumbs on glass, with autocorrect and
prediction, would teach the model the wrong hands and make the record
untrue, so a touch screen never types with its on screen keyboard.

No browser can ask the system which keyboards are connected. What it can
see is where a key press came from: the on screen keyboard only exists while
a text field has focus, and the phone app focuses none outside a run. A
trusted key press that arrives while nothing editable has focus can only
come from a hardware keyboard (`phone/keyboard.ts`). Until one does, Today
shows "Connect a keyboard" and there is nothing to start. Typing in a field,
such as the Settings search, proves nothing.

Once proved:

- Today offers Flow, Drill, Learn and Code. Start, or Enter, opens the run
  full screen with Done to go back. Problem words get their drill button.
- The typing field asks for no on screen keyboard (`inputmode="none"`), so
  even inside a run only hardware keys type.
- Runs are scored, saved and learned from exactly as on a computer.
- Restart takes a second tap within four seconds, so a stray touch doesn't
  throw a run away. Escape still restarts from the keyboard.
- It holds for the visit. A reload asks for a key press again, so a keyboard
  put away since is not taken on trust.

## Layout

- Touch targets are at least 44 px, and the phone app's own text (tabs,
  the keyboard card, run rows) is 14 px or more.
- Padding follows the safe areas: the notch or Dynamic Island, rounded
  corners and the home indicator (`viewport-fit=cover`).
- Content is one column up to 44 rem wide, centred on a tablet, with the tab
  bar's items kept together in the middle.
- Under 760 px the year calendar scrolls sideways starting at today, and the
  calendar and letter pair grid each get a list to look up a day you
  practised or a measured pair, slowest first. A desktop keeps the pictures
  only.
- Folding, unfolding or turning the device mid run never restarts it: the
  text, caret and clock carry on, and charts redraw at the new width.

## Home screen

`manifest.webmanifest` and the Apple tags in `index.html` make Add to Home
Screen open Peckless full screen with its own icon (`public/icon.svg`,
rendered to `apple-touch-icon.png`, `icon-192.png` and `icon-512.png`). There
is no service worker, so it still needs a connection to load.

## Tests

`e2e/mobile.spec.ts` runs on an iPhone 14 Pro profile in WebKit
(`mobile-webkit`, on every pull request) or Chromium (`mobile-chromium`):

```sh
BROWSERS=mobile-webkit pnpm e2e
```

It opens every tab and Settings at 320 × 568, 393 × 852, 852 × 393 and two
wide touch layouts (626 × 890, 890 × 626) and fails if any element sticks out
past the right edge. The page clips sideways overflow, so the check measures
each element's box rather than the page width, and a test adds a 2000 px box
to prove the check can fail. It also covers: typing locked until a key press
with nothing focused, a key press in a field not counting, a run scored the
same across a turn of the device and listed on Runs at 320 px, the two tap
restart, the tab addresses and the back button, the manifest, and a mouse at
1000 px getting the desktop app.

Emulation can't attach a real keyboard to an iPhone. Before a release, check
on a phone: pairing a Bluetooth keyboard and pressing a key, a run with it,
turning and folding mid run, Add to Home Screen, and light and dark themes.
