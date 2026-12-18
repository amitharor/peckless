# Performance

Measured values, not targets. Every number here comes from a script in this
repo, so anyone can run it again and compare.

## Input latency

"It feels instant" as two numbers per keystroke:

- **Handler:** the time the app spends answering one key. This is the work
  Peckless controls: run the reducer, repaint one character, set the caret's
  target, point the finger guide.
- **Paint:** from the key event's own timestamp until the frame that shows
  the change has been styled, laid out and painted on the main thread.

### Result

Flow, 30 seconds, a scripted typist at about 70 WPM with slips and
corrections. Measured on 2026-12-06.

| CPU       | Keys | Handler median | Handler p95 | Handler max | Paint median | Paint p95 | Paint max |
| --------- | ---- | -------------- | ----------- | ----------- | ------------ | --------- | --------- |
| Full      | 188  | 0.2 ms         | 0.3 ms      | 2.1 ms      | 10.4 ms      | 17.0 ms   | 28.7 ms   |
| Slowed 4x | 178  | 0.7 ms         | 1.8 ms      | 21.5 ms     | 15.1 ms      | 20.9 ms   | 66.1 ms   |

The budget is a handler p95 under 4 ms. It holds with room to spare, also
with the CPU slowed four times.

### In CI

Every pull request that touches the app, the core package or the script
runs `pnpm measure:latency <url> --check` on a GitHub runner
(`.github/workflows/latency.yml`). It fails if, at either CPU rate, the
handler p95 passes 4 ms, the paint p95 passes 50 ms, or fewer than 95% of
keys paint. Paint gets a loose bound because shared runners vary; the
handler budget is the one the app controls. The script also prints p99.

### How to read it

- Paint can not beat the display. At 60 Hz a frame comes every 16.7 ms, so a
  key waits 8.3 ms on average for the next one before any work counts. A
  10.4 ms median means the app adds about 2 ms on top of that wait.
- The maximum is one key in a run and moves between runs: 1.4 and 2.1 ms at
  full speed across two runs, 11.5 and 21.5 ms slowed 4x. The median and p95
  were stable.
- The caret glides on its own animation frames after the handler returns.
  That work is inside the paint number, not the handler number.

### Reference machine

| Part    | Value                                                  |
| ------- | ------------------------------------------------------ |
| CPU     | Intel Xeon at 2.30 GHz, 2 virtual cores (cloud server) |
| Memory  | 7 GB                                                   |
| Browser | Chrome for Testing 158.0.8127.88, headless, 1440 x 900 |
| Build   | Production build served from the same machine          |

This is a modest shared server, slower than a current laptop. It has no
real display, so the frame rate is Chrome's simulated 60 Hz.

### Method

```sh
pnpm build
pnpm measure:latency http://localhost:4173
```

The script opens the app in Chrome and types through the real keyboard path.

1. A capturing `beforeinput` listener on the window stamps the start, and a
   bubbling one stamps the end. The app's own handler runs between them, so
   the app carries no measuring code.
2. For paint, the capturing listener asks for the next animation frame and,
   inside it, posts a message. The message task runs right after that
   frame's rendering, and its time minus `event.timeStamp` is the sample.
3. Chrome's `Emulation.setCPUThrottlingRate` slows the CPU for the second run.

### Limits

- One machine, one browser. Safari, Firefox, phones and a real 120 Hz
  display are not measured yet.
- Paint is main thread time. The compositor and the screen add delay after
  it that a page can not observe.
- Flow only. Learn draws a keyboard and more per key; it was last measured by
  hand at a 6.8 ms mean per key with the CPU slowed 4x, before this script
  existed.

## Bundle size

The first route's JavaScript is 112 KB gzip (measured on 2026-12-17)
against a budget of 200 KB. CI fails the build if it grows past the budget
(`scripts/bundle_budget.mjs`).
Stats, Settings and Account load the first time they are opened, so the
practice screen never waits for them.
