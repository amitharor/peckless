# 0003: The typing path runs outside React

Status: accepted

## Context

A typing test must respond within a frame. Re-rendering a component tree with
hundreds of character elements on every key risks missing that.

## Decision

React renders the practice screen once. An imperative controller then owns the
hot path: it runs the reducer, changes one character's class and moves the
caret with a CSS transform. React state changes only when a test starts or ends.

## Alternatives

- **React state per keystroke:** simplest, but ties latency to reconciliation.
- **Canvas rendering:** fast, but loses text accessibility and selection.

## Benefit here

Work per key is constant and small, and independent of how much text is shown.

## Cost

Two rendering styles in one screen. The controller is kept small and has no
knowledge of scoring rules.

## Revisit when

Measured input latency shows the simpler React approach would also meet the
budget.
