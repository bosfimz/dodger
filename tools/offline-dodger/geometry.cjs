"use strict"

// Standalone Node-only geometry for synthetic recordings. No game SDK, hooks, live data,
// input access, timers, storage, network, or order emission. Time is in seconds.
function finite(x, name) {
  if (!Number.isFinite(x)) throw new RangeError(name + " must be a finite number")
  return x
}
function nonnegative(x, name) {
  finite(x, name)
  if (x < 0) throw new RangeError(name + " must be nonnegative")
  return x
}
function disc(d) {
  if (!d || typeof d !== "object") throw new TypeError("expected a moving disc")
  for (const key of ["x", "y", "vx", "vy"]) finite(d[key], key)
  nonnegative(d.radius, "radius")
}
function list(xs, name) {
  if (!Array.isArray(xs)) throw new TypeError(name + " must be an array")
}
function calc(x) { return finite(x, "derived geometry") }

// Sweep both discs continuously over the closed interval [0, horizon]. A tangent counts
// as one contact; initial overlap counts even at horizon zero. No global padding on radii.
function firstContact(a, b, horizon) {
  disc(a); disc(b); nonnegative(horizon, "horizon")
  const dx = calc(b.x - a.x), dy = calc(b.y - a.y)
  const r = calc(a.radius + b.radius), distance = calc(Math.hypot(dx, dy))
  if (distance <= r) return 0
  if (horizon === 0) return null
  const vx = calc(a.vx - b.vx), vy = calc(a.vy - b.vy)
  // Scale velocity before taking its perpendicular: two identical velocities never close.
  const scale = Math.max(Math.abs(vx), Math.abs(vy))
  if (scale === 0) return null
  const sx = vx / scale, sy = vy / scale, unitLength = Math.hypot(sx, sy)
  const along = calc((dx * sx + dy * sy) / unitLength)
  if (along <= 0) return null
  const across = calc(Math.abs(dx * sy - dy * sx) / unitLength)
  if (across > r) return null
  const chord = calc(Math.sqrt(r - across) * Math.sqrt(calc(r + across)))
  // Near the circle, direct subtraction loses the small time-to-contact. Factor the
  // quadratic's constant term instead. Farther away direct subtraction is better.
  const entry = along > 2 * chord ? along - chord :
    calc((distance - r) * (calc(distance + r) / calc(along + chord)))
  const t = (entry / unitLength) / scale
  return t <= horizon ? Math.max(0, t) : null
}

// Replay a fixed list of velocity legs; each obstacle advances from its initial position
// using the absolute elapsed time. The earliest hit is reported but does not stop replay.
function assessPath(actor, obstacles, legs) {
  disc(actor); list(obstacles, "obstacles"); obstacles.forEach(disc); list(legs, "legs")
  let x = actor.x, y = actor.y, elapsed = 0, firstHit = null
  function scan(vx, vy, dt) {
    const subject = {x, y, vx, vy, radius: actor.radius}
    for (let i = 0; i < obstacles.length; i++) {
      const o = obstacles[i]
      const other = { ...o, x: calc(o.x + o.vx * elapsed), y: calc(o.y + o.vy * elapsed) }
      const local = firstContact(subject, other, dt)
      if (local === null) continue
      const time = calc(elapsed + local)
      if (firstHit === null || time < firstHit.time ||
          (time === firstHit.time && i < firstHit.obstacleIndex)) firstHit = { time, obstacleIndex: i }
    }
  }
  if (legs.length === 0) scan(0, 0, 0)
  for (const leg of legs) {
    const dt = nonnegative(leg.duration, "leg duration")
    const vx = finite(leg.vx, "leg vx"), vy = finite(leg.vy, "leg vy")
    if (firstHit === null || firstHit.time === elapsed) scan(vx, vy, dt)
    x = calc(x + vx * dt); y = calc(y + vy * dt); elapsed = calc(elapsed + dt)
  }
  return {firstHit, end: {x, y}, duration: elapsed}
}

// Compare a supplied set of prerecorded paths only. Doesn't synthesize movement.
// Equal duration is required, so a short or stationary recording cannot win simply by
// spending less time in the scene. When two paths are safe, prefer progress to the goal.
function choosePath(actor, obstacles, options, goal) {
  list(options, "options")
  if (options.length === 0) throw new RangeError("at least one prerecorded path required")
  finite(goal.x, "goal.x"); finite(goal.y, "goal.y")
  let best = null, bestTime = -Infinity, bestDistance = Infinity, duration
  for (let i = 0; i < options.length; i++) {
    const result = assessPath(actor, obstacles, options[i])
    if (i === 0) duration = result.duration
    // Allow only floating point summation noise, not materially different horizons.
    if (Math.abs(result.duration - duration) > 16 * Number.EPSILON * Math.max(duration, result.duration)) {
      throw new RangeError("prerecorded paths must have equal durations")
    }
    const time = result.firstHit === null ? Infinity : result.firstHit.time
    const distance = calc(Math.hypot(result.end.x - goal.x, result.end.y - goal.y))
    if (time > bestTime || (time === bestTime && distance < bestDistance)) {
      best = {index: i, ...result}; bestTime = time; bestDistance = distance
    }
  }
  return best
}

module.exports = { firstContact, assessPath, choosePath }
