# 0006: The Lab is a page of the app, and saves nothing

Status: superseded by [0007](0007_film_replaces_the_lab.md)

## Context

The ML is the most interesting part of Peckless and the hardest to see.
Stats shows what your model found, but not how it gets there, how often it
is right, or what it does with too little data. A first attempt put a lab
on a separate HTML page with its own styles and its own typing code.

## Decision

The Lab is a page of the app at `/lab`, next to Stats and Settings, that
tells one short story on a simulated typist: their run plays by itself,
then four steps show every key timed, the habits the model found against
the ones we planted, the drill it picks, and your own model. Nobody types
on the page, so nothing can go wrong with input, and nothing is saved.
The typist and model come from `packages/core/src/simulate.ts` and
`model.ts`, the code the app and the experiment use, and the pictures are
the Stats pieces (`stats/pieces.tsx`, the key map).

## Alternatives

- **A separate page:** quick to build, but it looked and behaved unlike
  the app, duplicated the typing logic badly, and shipped the research
  simulator to everyone.
- **A sandbox section on Stats:** Stats is a report on you, and a
  throwaway model there would blur what is real.
- **Four tools to play with** (train a model by typing, inspect a word, a
  planted habits player, a drill picker simulation): built and shipped
  once, and too hard to follow for anyone new. Typing on the page also
  failed whenever focus wasn't exactly on its small box.

## Cost

One more page to keep accessible and tested, and the simulator moves into
the core package. Lazy loading keeps it off the first route: the Lab is a
separate chunk of about 5 KB gzipped.
