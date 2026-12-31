# Changelog

## Unreleased

- Peckless on phones and tablets: an app of its own on any touch screen,
  with Today, Progress, Weak spots and Runs, Settings and Account as sheets,
  and Add to Home Screen opening it full screen. Typing opens only after a
  key press proves a hardware keyboard is connected; the on screen keyboard
  never types, so the record and the model stay true to your hands
  ([how it works](docs/mobile.md)).
- Laid out for iPhone Duo as Apple describes: the bars become a rail on the
  trailing edge of the outer display and of the inner display on its side,
  wide screens show two panes split at the hinge, sheets open past the
  hinge, and a run on the inner display sideways keeps above the fold.
  Safari's fold APIs are used when switched on. As a home screen app, the rail shares
  the column iOS keeps for the time and battery instead of adding another
  beside it. In Safari on the outer display, which keeps that column
  for its own buttons, the tabs float just above Safari's address bar.
- Liquid Glass, as Apple describes it, for the controls and nothing else:
  on a touch screen the toolbar group, the tab bar (which shrinks to the
  current tab as you scroll down to read), a sheet's Close and a run's
  toolbar; on a computer the header, which on a wide window now stays at
  the top of long pages. Selection is a platter with a tinted label, content fades under
  the bars as it scrolls, and the glass turns solid with Reduce
  Transparency or Increase Contrast
  ([the rules](docs/design.md#liquid-glass-the-controls-layer-only)).
- Sheets on a touch screen rise from the bottom with a grabber and a Close
  symbol, close with a swipe down or Escape (Escape could be missed before),
  and open centered on a tablet. Signing in is a sheet too.
- Layout fixes at every screen size: Today's numbers and next gains no
  longer run past the edge of the Duo's outer display on its side, a long
  record date and long chart captions stay inside a 320 px phone, the
  Account page stacks inside a narrow sheet on a wide screen, the address
  for assistants shows in full, and small buttons in Settings and Account
  are at least 44 px.
- The header fits on one row on desktop again; signed out, it wrapped even
  at 1440 px. Signed out, Account now says how to sign in instead of showing
  nothing. Charts shrink when the window does, and Settings choices wrap on
  narrow screens instead of running off the edge.
- Page views on the live site are counted with Vercel Web Analytics: the
  path only, never what you type, and nothing from browsers with Global
  Privacy Control or Do Not Track on
  ([what is sent](docs/accounts_and_sync.md#page-views)).
- Long term stats in a private GitHub repository, updated after every
  finished run: a README with the latest run and an animated poster of
  your speed, practice habits and the typing model, every run as CSV
  (newest first), and a snapshot of your numbers and the model after each
  one. Off unless set up ([how](docs/stats_repo.md)).

## 1.2.0

The typing model learns faster, lets go of fixed habits, and checks
everything it reads back from storage.

### The model

- **A refit after every run.** The model still learns each key as it comes,
  then fits both regressions again on your last 30 runs on this device (at
  most 6,000 keys), each run counting half as much as one 12 runs newer.
  Key times are solved exactly; slips by Newton's method with a line
  search, run until it settles. It takes about 7 ms
  ([ADR 0008](docs/adr/0008_refit_after_each_run.md)).
- **Better predictions.** In the experiment, after 20 runs the model
  predicts unseen runs' slips 4.8% and key times 16.7% better than a
  typist's own averages, up from 3.1% and 11.2%. On 40 simulated typists,
  not real ones ([experiment](docs/experiment.md)).
- **It lets go.** When a typist fixes a habit, its learned effect halves
  in 14 runs, where before it hadn't halved after 20.
- **Recent keys stay on the device.** They hold habit flags, slips and
  timings, never letters, and only the model's weights sync. A device whose
  model has learned elsewhere since it last practised drops its kept keys
  and learns key by key until it has 30 runs of its own. Switching devices
  every 10 runs or more often loses most of what the refit adds
  ([devices](docs/devices.md)).

### Reliability

- The slip refit could run away after runs with no slips. It now has a
  line search, a weak pull on the baseline, a convergence test and a
  fallback. No stored model was affected.
- Every stored model is checked field by field when the app, the stats API
  or the shared prior reads it: weights, counts, scores and calibration,
  the prior and drill choices. What can be put right is; what's sound is
  kept.
- Pasted, composed and unverified runs no longer set off a refit.
- Syncing between two devices checks both models before keeping the one
  that has learned more.
- Switching straight from one account to another no longer carries the
  first account's unsent changes into the second. Requests still running
  for the old account are cancelled, and their late answers ignored; its
  unsent changes wait on the device until it signs in again. The server
  refuses a write meant for a different account than the one signed in.

### Film

- With reduced motion, the Film page opens on its last card as before, and
  no longer downloads the 2.9 MB film unless you press play.

### Research

- Each habit taken away when training as well as when predicting.
- The app's model against naive Bayes, a tree, boosted trees and a small
  neural network, with what each costs to train
  ([model speed](docs/model_speed.md)).
- A habit that goes away, a refit's hard cases, and switching devices.

### Engineering

- Release branches run Chromium, Firefox and WebKit and scan the whole
  history for secrets. Browser tests run on Playwright's own image.
- 211 unit tests and 44 browser tests.

## 1.1.0

- Film: half a minute of the real app, where the page itself is the film.
  It replaces the Lab; old /lab links still work.
- MCP: newer assistants no longer hold a connection open until it times
  out.
- Sync: a run that fails to upload is sent again on its own.
- CI: pull requests test in Chromium; main still tests Chromium, Firefox
  and WebKit.

## 1.0.0

The first public release: Flow, Drill, Code and Learn; stats; a typing
model trained in the browser after every run; a drill bandit and spaced
review; offline first sync with passkeys or GitHub; and an MCP connector.
