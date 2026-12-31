# Responsive mobile architecture

This branch does not change the typing controller, core reducers, scorer, ML model, bandit, database schema, sync implementation, or deployment configuration. Mobile layout is handled with CSS and the Visual Viewport API; the viewport observer writes layout variables at most once per animation frame and does not subscribe the typing controller to resize events.

## Input and scoring contract

- Coarse-pointer devices start in **Touch preview**. This is an explicit, unranked preview; its result is presented locally, not recorded as a run, best, pace calibration, profile update, bandit reward or ML training. No preview run is sent to account sync. Ordinary settings changes continue to work and sync.
- Select **Physical keyboard** to use the existing ranked pipeline. Learn requires this selection; it is a course in physical keyboard finger placement, not touchscreen thumb typing. The selection lasts for the page visit, including rotations and internal navigation. Desktop fine-pointer users start in the existing physical mode.
- On a coarse pointer, the typing field requests `inputmode=none` in physical mode. The browser may not honor this hint; it does not detect which physical hardware is attached or guarantee that a keyboard won't appear.
- Preview requires an explicit tap to focus the textarea. The textarea remains at least 16px in font size to avoid iOS form zoom. When the software keyboard visibly reduces the viewport, compact styling removes peripheral controls and suppresses the finger guide; a Hide keyboard button dismisses it. The clock is not paused by closing the keyboard.
- A touch restart asks for confirmation; an active Learn lesson has a Leave lesson action. Resize does not regenerate target text or remount the controller.

## Layout

The existing mascot, colors, font families, text and chart identity remain. The narrow shell stacks navigation and practice controls, respects safe-area insets, and keeps long pages in normal document flow. Desktop sections retain their index and the history table. On narrow screens Stats and Settings offer section pickers; Stats groups its destinations, supports scrolling and explicit values in matrices, prioritizes the slowest-pairs ranking, and presents expandable run cards, preserving filters and CSV export. Film stays on its existing route with wrapping controls, reduced-motion behavior and no continuous frame loop while paused.

## Verification

Commands:

```sh
pnpm lint
pnpm typecheck
pnpm test
pnpm build
node scripts/bundle_budget.mjs
BROWSERS=mobile-webkit pnpm e2e
BROWSERS=mobile-chromium pnpm e2e
```

The mobile suite uses Playwright's iPhone 14 Pro touch profile with six CSS viewport stress cases: 320×568, 393×852, 440×956, 852×393, 626×890, and 890×951. The latter two are synthetic wider/foldable layouts, not verified specifications of a particular iPhone Duo. The suite covers direct routes and aliases, mode navigation, touch preview isolation, physical scoring, resizing, restart confirmation and mobile section navigation. Full CI uses the pinned Playwright image and PostgreSQL for existing desktop, authentication and sync tests. The existing Flow latency budget also runs on this development branch.

Local verification: 224 existing unit tests passed (166 core, 47 web, 11 API); lint, type checks, build and first-route JS bundle budget passed. Browser execution in the local environment was blocked before any assertions by missing WebKit host dependencies and unavailable Chromium binaries. CI and real-device verification remain required; neither emulation nor a responsive screenshot validates the native iOS keyboard.

## Release acceptance (before merging)

- On physical iPhone Safari, check portrait and landscape, browser chrome expanded/collapsed, keyboard shown/hidden, input focus and opening/closing the account panel. Repeat on the actual Duo in both usable screen configurations; capture CSS viewport dimensions with Visual Viewport and compare the layouts. Test with and without a Bluetooth keyboard.
- Start a physical Flow run on desktop and mobile, rotate or resize mid-run, confirm the target, caret and count survive; finish the same known key trace at an equal duration and compare WPM, accuracy, run detail, history and model increments. Run Learn onboarding, Code and Drill with a physical keyboard. Confirm touch preview does not alter bests, history, learned keys, XP or account sync.
- Sign in to a test account, complete physical runs on two devices, inspect sync and account switching. Do not use a production account or dataset for regression fixtures.
- Verify default and dark themes, larger text, VoiceOver, account modal focus, chart selections, settings audio, history details, export, Film play/pause/replay and reduced motion.
- Check CI's browser, package, lint, experiment and latency checks before merging. Compare desktop screenshots at original widths and record real-device evidence for any unresolved Safari keyboard behavior. No production deployment is needed for these checks.
