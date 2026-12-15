# 0007: A film of the real app replaces the Lab

Status: accepted

## Context

The Lab (0006) explained the model on a simulated typist in four steps.
It was accurate but slow to get: someone new had to read four sections
and know what a planted habit was before any of it paid off. People
landing on the app for the first time want to see what it does before
they decide to type.

## Decision

The Lab's place in the header goes to a Film page at `/film`. It plays
half a minute of the real app on a seeded demo account: one run, the
habits Stats found, how well the model times unseen keys, and the drill
it writes. The page is the film rather than a player on a page:

- The footage carries no text. Cards, numbers and captions are the page's
  own text, drawn each frame from the video's clock, so they stay sharp,
  reflow on a phone and can be read by a screen reader.
- The numbers come from `apps/web/src/film/take.ts`, logged from the app
  on screen while it was filmed, and belong with `public/film.mp4`.
- It plays muted and inline, with Pause, Sound and Skip. With reduced
  motion it opens on its last card, which is the page: the header comes
  back with a button to start typing.
- `/lab` still works and lands on `/film`.

## Alternatives

- **Keep the Lab and add the film above it:** two explanations of the
  same thing, and the slower one is what people scroll into.
- **A plain video with burned in captions:** looks like an embed, blurs
  its text when scaled, and can't adapt to a phone.
- **A game against the model:** simulated over 40 typists, it beat chance
  by too little to feel like a game.

## Cost

A 2.9 MB video in the repo, and filming again whenever the app's look
changes enough to date it. The planted habits check now lives only in the
experiment (`pnpm experiment`), where it was measured anyway.
