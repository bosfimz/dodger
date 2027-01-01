# Offline 2D collision regression fixtures

This directory is a standalone local Node.js exercise using invented recordings
of abstract disks moving in an empty 2D plane. It does not import the game SDK,
read live data, emit movement commands, or participate in the Octarine build.

From the project directory, with locally installed Node.js (v22 verified):

```powershell
node --test tools/offline-dodger/geometry.test.cjs
```

The test file imports `geometry.cjs` as a pure CommonJS module. It needs no
package installation, game launch, account, network, or generated assets.
Avoid adding these files to the active game's entry point or bundle.

## Regressions covered

- Straight line, relative velocity, initial overlap and tangency (including
  zero horizon and zero radius), separating/stationary disks.
- Near-contact versus near-miss; exact time horizon inclusion/exclusion.
- Continuous contact between two samples when both endpoint snapshots miss.
- Evaluation of pre-recorded legs, an explicit initial delay, and moving
  obstacles whose time must not restart at a leg boundary.
- Earliest contact from multiple obstacles, final position, zero-duration legs,
  invalid quantities, and input immutability.
- A fixed 120 Hz recording replayed at 30, 60 and 144 render Hz. The three
  results must be identical and match an independently calculated contact
  (0.7375 s, tick 89), with the same final position (9.6, 0) at 240 ticks.

All distances and times here are generic simulation units and seconds.
The fixtures measure only deterministic recorded geometry and timing, not
performance, game-specific mechanics, or real-world timing. Passing them
does not prove correct behavior against any external application, game map,
or game client, nor does it test any live input or collision engine.
