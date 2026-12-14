# 0001: A static single page app with Vite and React

Status: accepted

## Context

Peckless is an interactive tool. Nothing on the practice screen needs to be
rendered on a server, and the project must cost nothing to host.

## Decision

Build a static single page app with Vite, React and strict TypeScript.

## Alternatives

- **Next.js:** server rendering and a server runtime add weight and hosting
  constraints with no benefit for a client heavy trainer.
- **No framework:** viable for the practice screen, but Progress, Settings and
  account screens benefit from components.

## Benefit here

The build is plain files on a CDN: fast first load and free hosting.

## Cost

No server rendered content for search engines. Acceptable for an app.

## Revisit when

A public content site (lessons, guides) needs to rank in search.
