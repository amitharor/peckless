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

## Layout on iPhone Duo and every other touch screen

The layout follows Apple's guidance for iPhone Duo ([Designing for iPhone
Duo](https://developer.apple.com/design/human-interface-guidelines/designing-for-iphone-duo),
[Preparing your app for iPhone Duo](https://developer.apple.com/documentation/technologyoverviews/preparing-your-app-for-iphone-duo))
and WebKit's notes for Safari 27.1. Apple asks for two size classes rather
than a layout per pose, so `phone/layout.ts` decides from the viewport alone
and writes `data-bars` and `data-columns` on the root for the CSS:

| Viewport (Safari 27.1, CSS px)      | Bars                                               | Panes |
| ----------------------------------- | -------------------------------------------------- | ----- |
| Outer display upright, 382 × 580    | Floating tabs in Safari, rail as a home screen app | One   |
| Outer display sideways, 594 × 368   | Rail on the right edge                             | One   |
| Inner display upright, 669 × 867    | Top bar, floating tabs                             | One   |
| Inner display sideways, 951 × 585   | Rail on the right edge                             | Two   |
| Two apps on the inner display, 385  | Floating tabs in Safari, rail as a home screen app | One   |
| A regular iPhone upright, 393 × 852 | Top bar, floating tabs                             | One   |
| A phone on its side, 852 × 393      | Rail on the right edge                             | Two   |
| An iPad, 820 wide or more           | By its shape                                       | Two   |

- **Bars.** Where height is scarce (sideways, or short for its width like
  the outer display) the top bar and the tab bar become one rail on the
  trailing edge, the way iOS moves toolbars and tab bars there on iPhone
  Duo: the bird, Settings and your account at the top, the four tabs at the
  bottom as icons. Only a tall screen keeps bars along the top and bottom,
  as Apple keeps them on the inner display upright. As a home screen app on
  the outer display, iOS keeps a column on the trailing edge for the time
  and battery (its right safe area inset, about 84 points); the rail shares
  that column below them, the way a native tab bar does, rather than
  sitting beside it. In Safari on the outer display upright, Safari
  keeps that column for its own buttons and floats its address bar along
  the bottom, so a rail of the page's own would sit beside Safari's. There
  the tabs float in a glass capsule just above Safari's address bar, and
  Settings and the account sit by the large title. Sideways, where
  Safari's controls are not on the side, the rail is 3.5rem.
- **The tab bar** is a floating glass capsule, as iOS 26 draws its own:
  margins on both sides, blurred paper behind, the selected tab a yolk lens.
  In Safari the side margins are what let it sit just above Safari's
  floating address bar and follow it as it grows and shrinks on scroll; a
  bar spanning the full width and touching the bottom makes Safari's bar
  stop floating instead. With Reduce Transparency on, or where a browser
  cannot blur, it is the same capsule in solid paper.
- **Panes.** From 800 px wide each tab shows its summary and its detail
  side by side, as Mail does on the inner display: Today's keyboard card and
  speed beside this week, records and progress beside activity and timing,
  key speeds and pairs beside habits and slips, the Learn course beside
  every run. The gap between the panes sits in the middle of the screen,
  where the hinge is, so a half folded Duo reads like an open book. Upright
  the inner display is 669 wide, and two panes would leave each under 300,
  so it stays one column, the "stacked layout that becomes two columns when
  wide" Apple describes. Each pane is a CSS container, so a section in it
  lays out as it would on a phone of that width.
- **Sheets.** Settings and Account fill the outer display, with Done at the
  top of the rail. On a wide screen they open over the half past the hinge,
  clear of the fold, with the other half dimmed.
- **A run.** On a short or sideways screen Done and Restart move to a rail
  on the trailing edge, and the modes stay above the text they change. On
  the inner display sideways the text sits in the top half, clear of the
  hinge when the Duo stands like a laptop.
- **The fold.** Safari 27.1 can report it through the Device Posture and
  Viewport Segments APIs, a developer preview behind feature flags (Settings,
  Apps, Safari, Advanced, Feature Flags). When it does, the panes split at
  the fold's real position and a run keeps to the left page when the Duo is
  held like a book. Without it the hinge is taken to be the middle.
- **Safe areas.** Left and right insets differ on iPhone Duo, so each side
  reads its own inset; padding also follows the notch or Dynamic Island,
  rounded corners and the home indicator (`viewport-fit=cover`). Safari 27.1
  does not yet draw a page behind its own controls on the outer display, so
  the page's colour fills that strip.
- Touch targets are at least 44 px, and the phone app's own text is 14 px
  or more. Under 760 px wide (or in a pane that narrow) the year calendar
  scrolls sideways starting at today, the calendar and letter pair grid each
  get a list to look up a day or a pair, and runs become a list.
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

It opens every tab and Settings at each Safari 27.1 viewport on iPhone Duo
(382 × 580, 594 × 368, 669 × 867, 951 × 585, 385 × 571) and at 320 × 568 and
393 × 852, and fails if any element sticks out past the right edge. It checks
that the bars become a rail where Apple puts them on the side and stay along
the bottom on tall screens, and that a wide screen's detail pane starts past
the hinge. The page clips sideways overflow, so the check measures
each element's box rather than the page width, and a test adds a 2000 px box
to prove the check can fail. It also covers: typing locked until a key press
with nothing focused, a key press in a field not counting, a run scored the
same across a turn of the device and listed on Runs at 320 px, the two tap
restart, the tab addresses and the back button, the manifest, and a mouse at
1000 px getting the desktop app.

Emulation can't attach a real keyboard to an iPhone. Before a release, check
on a phone: pairing a Bluetooth keyboard and pressing a key, a run with it,
turning and folding mid run, Add to Home Screen, the Duo held like a book and
like a laptop, and light and dark themes.
