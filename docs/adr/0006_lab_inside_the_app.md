# 0006: The Lab is a page of the app, and saves nothing

Status: accepted

## Context

The ML is the most interesting part of Peckless and the hardest to see.
Stats shows what your model found, but not how it gets there, how often it
is right, or what it does with too little data. A first attempt put a lab
on a separate HTML page with its own styles and its own typing code.

## Decision

The Lab is a page of the app at `/lab`, next to Stats and Settings, built
from the same template and pieces (`page/Page.tsx`, `stats/pieces.tsx`)
and the same typing controller as Flow. Its models live in React state
only: a round there never trains your model, saves a run, changes a record
or makes a request. The simulated typists and drill picker it shows come
from `packages/core/src/simulate.ts`, the code the experiment uses.

## Alternatives

- **A separate page:** quick to build, but it looked and behaved unlike
  the app, duplicated the typing logic badly, and shipped the research
  simulator to everyone.
- **A sandbox section on Stats:** Stats is a report on you, and a
  throwaway model there would blur what is real.

## Cost

One more page to keep accessible and tested, and the simulator moves into
the core package. Lazy loading keeps it off the first route: the Lab is a
separate chunk of about 6 KB gzipped.
