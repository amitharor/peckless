# Phones and tablets

Peckless teaches touch typing on a physical keyboard. A phone is still useful
for it: checking Stats, changing settings, or practising with a Bluetooth
keyboard. This page covers how the app adapts to a touch screen and what it
keeps apart.

## Two ways to type on a touch screen

A touch screen (`pointer: coarse`) offers a choice above the text:

|                                       | Physical keyboard                | Touch preview            |
| ------------------------------------- | -------------------------------- | ------------------------ |
| For                                   | A Bluetooth or attached keyboard | The on screen keyboard   |
| Saved to history and synced           | Yes                              | No                       |
| Sets bests, pace and the typing model | Yes                              | No                       |
| Moves Learn or Drill on               | Yes                              | No                       |
| Result shown                          | Yes                              | Yes, marked as a preview |

Thumbs, autocorrect and predictive text would make the physical keyboard
record and the model wrong, so a preview run stops before anything is
recorded. A preview result says so under the numbers.

The choice is kept on the device (`peckless.input.v1` in local storage), not
synced: the same account can type on a laptop, a phone with a keyboard, and a
phone without one. A touch screen starts in Touch preview until you pick
Physical keyboard once. A mouse or trackpad never sees the choice and always
types the ranked way, whatever the window's width.

With Physical keyboard picked on a touch screen, the typing field asks for no
on screen keyboard (`inputmode="none"`). That is a request to the browser, not
detection of the keyboard you have plugged in.

Learn is a course in finger placement, so in Touch preview it shows what it
teaches and offers to switch rather than starting a lesson.

## Layout

The design is the same Peckless on every screen: the paper, the bird, the
sun, the fonts and the colours. What changes:

- **Header.** One row from 1089 px wide. Below that, three rows: the name and
  account, then Stats, Film and Settings, then the modes.
- **Typing.** On a touch screen there is a Start typing button (a tap is
  needed to open the on screen keyboard) and, during a run, Restart run. It
  takes a second tap within four seconds, so a stray touch doesn't throw a
  run away, and it never closes the keyboard. Escape still restarts with a
  keyboard. Learn has Leave lesson the same way.
- **On screen keyboard.** The app watches the visible area (Visual Viewport
  API) and, when the keyboard covers more than 120 px while the typing field
  has focus, drops everything but the text and offers Hide keyboard. This
  runs at most once a frame and never reaches the typing controller, so a
  resize, rotation or fold never restarts or slows a run.
- **Safe areas.** Padding respects the notch, rounded corners and the home
  indicator (`viewport-fit=cover`).
- **Stats and Settings.** Under 960 px the section index becomes a Jump to
  section list. Under 760 px the year calendar scrolls sideways, starting at
  today; the calendar and the letter pair grid each get a list to look up a
  day you practised or a measured pair (slowest first), since cells that small
  are hard to tap; and every run becomes a card that opens to its details.
- **Inputs** are 16 px or more so Safari doesn't zoom in on focus, and touch
  controls are at least 44 px tall.

## Tests

`e2e/mobile.spec.ts` runs on an iPhone 14 Pro profile in WebKit
(`mobile-webkit`, on every pull request) or Chromium (`mobile-chromium`):

```sh
BROWSERS=mobile-webkit pnpm e2e
```

It opens every page at 320 × 568, 393 × 852, 440 × 956, 852 × 393 and two
wide touch layouts (626 × 890, 890 × 951) and fails if any element sticks out
past the right edge. The page clips sideways overflow, so the check measures
each element's box rather than the page width; a test adds a 2000 px box to
prove the check can fail. It also covers: a preview run never reaching
history, a physical run scoring the same across a resize and showing on
Stats at 320 px wide, the two tap restart, the keyboard choice surviving a
reload, and a mouse at 1000 px wide getting no touch controls.

Emulation can't open a real iOS keyboard. Before a release, check on a phone:
the keyboard opening and closing during a run, rotation mid run, a Bluetooth
keyboard, and light and dark themes.
