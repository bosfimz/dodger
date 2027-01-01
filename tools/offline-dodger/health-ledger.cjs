"use strict"

// A synthetic HP ledger, not a model of any game's item or ability. A manually recorded
// sequence is the only input. No clock, game API, optimization, or input generation.
function finite(x, name) {
  if (!Number.isFinite(x)) throw new RangeError(name + " must be finite")
  return x
}

function amount(x, name, positive = false) {
  finite(x, name)
  if (positive ? x <= 0 : x < 0) {
    throw new RangeError(name + (positive ? " must be positive" : " must be nonnegative"))
  }
  return x
}

function auditHealth(initial, events) {
  if (!initial || typeof initial !== "object") throw new TypeError("expected initial health")
  let maxHp = amount(initial.maxHp, "initial.maxHp", true)
  let hp = amount(initial.hp, "initial.hp")
  if (hp > maxHp) throw new RangeError("initial.hp exceeds maxHp")
  if (!Array.isArray(events)) throw new TypeError("expected a list of recorded events")
  let alive = hp > 0
  let defeatedAt = alive ? null : 0
  let previousTime = 0
  const entries = []

  function snapshot() { return {hp, maxHp, alive} }

  for (let index = 0; index < events.length; index++) {
    const event = events[index]
    if (!event || typeof event !== "object") throw new TypeError("expected an event at index " + index)
    const time = amount(event.time, "event.time")
    if (time < previousTime) throw new RangeError("events must be in chronological order")
    previousTime = time
    const type = event.type
    if (type !== "damage" && type !== "heal" && type !== "setMax") {
      throw new RangeError("unknown recorded event at index " + index)
    }
    const value = amount(event.amount, "event.amount", type === "setMax")
    const before = snapshot()
    const applied = alive
    // Equal timestamps preserve the original order; no event is moved to improve survival.
    if (applied) {
      switch (type) {
        case "damage":
          hp = value >= hp ? 0 : hp - value
          break
        case "heal":
          hp = value >= maxHp - hp ? maxHp : Math.min(maxHp, hp + value)
          break
        case "setMax":
          maxHp = value
          hp = Math.min(maxHp, hp) // a capacity increase is not a heal
          break
      }
      if (hp === 0) {
        alive = false
        defeatedAt = time
      }
    }
    entries.push({index, time, type, before, after: snapshot(), applied,
      reason: applied ? "applied" : "already-defeated"})
  }

  return {final: snapshot(), entries, defeatedAt}
}

module.exports = {auditHealth}
