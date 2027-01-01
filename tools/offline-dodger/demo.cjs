"use strict"

// Self-contained synthetic example. All tracks are predetermined and exist only here.
const {firstContact, assessPath, choosePath} = require("./geometry.cjs")
const actor = {x: 0, y: 0, vx: 6, vy: 0, radius: 0.15}
const crossing = {x: 3, y: -5, vx: 0, vy: 10, radius: 0.15}
const obstacles = [crossing], goal = {x: 6, y: 0}
const speedX = Math.sqrt(32) // lateral component +/-2, total speed still 6
const tracks = [
  [{duration: 1, vx: 6, vy: 0}],
  [{duration: 1, vx: 0, vy: 0}],
  [{duration: 0.5, vx: speedX, vy: -2}, {duration: 0.5, vx: speedX, vy: 2}]
]
const labels = ["straight", "wait", "sidestep"]
const expected = choosePath(actor, obstacles, tracks, goal)
const signedGap = t => Math.hypot(actor.x + actor.vx*t - crossing.x - crossing.vx*t,
  actor.y + actor.vy*t - crossing.y - crossing.vy*t) - actor.radius - crossing.radius
console.log(JSON.stringify({
  source: "synthetic recording only; no game connection",
  units: "seconds and arbitrary distance units",
  straightTrack: {endpointGaps: [signedGap(0), signedGap(1)], firstContact: firstContact(actor, crossing, 1)},
  prerecordedTracks: tracks.map((track, i) => ({name: labels[i], ...assessPath(actor, obstacles, track)})),
  bestRecordedTrack: labels[expected.index]
}, null, 2))
