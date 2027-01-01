"use strict";

// Pure offline regression tests. Fixtures are invented recordings in an abstract 2-D plane.
// No game client, SDK, hooks, live telemetry, automated inputs, or gameplay integration.
const { test } = require("node:test");
const assert = require("node:assert/strict");
const { firstContact, assessPath } = require("./geometry.cjs");

const disc = (x, y, radius = 1, vx = 0, vy = 0) => ({ x, y, vx, vy, radius });
const leg = (duration, vx = 0, vy = 0) => ({ duration, vx, vy });

function near(actual, expected, tolerance = 1e-8) {
  assert.equal(typeof actual, "number");
  assert.ok(Number.isFinite(actual), "time or coordinate must be finite");
  assert.ok(
    Math.abs(actual - expected) <= tolerance,
    `expected ${expected}, received ${actual} (tolerance ${tolerance})`
  );
}

test("approaching disks: relative velocity and first-contact time", () => {
  const a = disc(0, 0, 1, 1, 0);
  const b = disc(6, 0, 1, -1, 0);
  near(firstContact(a, b, 3), 2);
  near(firstContact(b, a, 3), 2);
});

test("tangent: one contact with no penetration", () => {
  near(firstContact(disc(-4, 2, 1, 2), disc(0, 0), 3), 2);
});

test("near miss and near tangent are distinct", () => {
  const eps = 1e-6;
  assert.equal(firstContact(disc(-4, 2 + eps, 1, 2), disc(0, 0), 3), null);
  const y = 2 - eps;
  near(
    firstContact(disc(-4, y, 1, 2), disc(0, 0), 3),
    (4 - Math.sqrt(4 - y * y)) / 2
  );
});

test("stationary separated disks never contact in the interval", () => {
  assert.equal(firstContact(disc(0, 0), disc(3, 0), 10), null);
});

test("equal velocity: relative position remains unchanged", () => {
  assert.equal(firstContact(disc(0, 0, 1, 4, -2), disc(3, 0, 1, 4, -2), 10), null);
});

test("initial overlap and initial tangency both count as time zero", () => {
  assert.equal(firstContact(disc(0, 0), disc(1, 0), 3), 0);
  assert.equal(firstContact(disc(0, 0), disc(2, 0, 1, 2), 3), 0);
});

test("zero horizon observes the starting position only", () => {
  assert.equal(firstContact(disc(0, 0), disc(1, 0), 0), 0);
  assert.equal(firstContact(disc(0, 0, 1, 100), disc(3, 0), 0), null);
});

test("zero radius points may contact", () => {
  near(firstContact(disc(-2, 0, 0, 1), disc(0, 0, 0), 3), 2);
});

test("contact exactly at horizon is included; later contact is excluded", () => {
  const a = disc(0, 0, 1, 2);
  const b = disc(5, 0);
  near(firstContact(a, b, 1.5), 1.5);
  assert.equal(firstContact(a, b, 1.5 - 1e-6), null);
});

test("continuous contact between ticks, missed by endpoint snapshots", () => {
  const a = disc(-5, 0, 0.1, 100);
  const b = disc(0, 0, 0.1);
  assert.equal(firstContact(a, b, 0), null);
  assert.equal(firstContact(disc(5, 0, 0.1, 100), b, 0), null);
  near(firstContact(a, b, 0.1), 0.048);
});

test("separating disks do not intersect in the future", () => {
  assert.equal(firstContact(disc(-3, 0, 1, -1), disc(0, 0), 100), null);
});

test("nonfinite numeric and negative radius/horizon are rejected", () => {
  const a = disc(0, 0);
  const b = disc(4, 0);
  for (const invalid of [-1, NaN, Infinity, -Infinity]) {
    assert.throws(() => firstContact(a, b, invalid), RangeError);
    assert.throws(() => firstContact({ ...a, radius: invalid }, b, 1), RangeError);
  }
  assert.throws(() => firstContact({ ...a, vx: NaN }, b, 1), RangeError);
  assert.throws(() => firstContact(a, { ...b, y: Infinity }, 1), RangeError);
});

test("multi-leg trace: obstacle time is absolute, not restarted at each leg", () => {
  const actor = disc(0, 0, 0.5);
  const obstacle = disc(3, 0, 0.5, -1);
  const result = assessPath(actor, [obstacle], [leg(1), leg(0.6, 1)]);
  assert.ok(result.firstHit);
  assert.equal(result.firstHit.obstacleIndex, 0);
  near(result.firstHit.time, 1.5);
  near(result.duration, 1.6);
  near(result.end.x, 0.6);
  near(result.end.y, 0);
});

test("recorded wait interval counts toward contact history", () => {
  const actor = disc(0, 0, 0.1);
  const obstacle = disc(-1, 0, 0.1, 10);
  const result = assessPath(actor, [obstacle], [leg(0.09), leg(0.1, 0, 1)]);
  assert.ok(result.firstHit);
  near(result.firstHit.time, 0.08);
  near(result.duration, 0.19);
  near(result.end.y, 0.1);
});

test("zero-duration leg does not move the object or advance time", () => {
  const actor = disc(0, 0, 0.5);
  const result = assessPath(actor, [], [leg(0, 100, -90), leg(0.5, 2)]);
  assert.equal(result.firstHit, null);
  near(result.duration, 0.5);
  near(result.end.x, 1);
  near(result.end.y, 0);
});

test("first contact at a bend between recorded legs is included", () => {
  const actor = disc(0, 0, 0.5);
  const obstacle = disc(2, 0, 0.5);
  const result = assessPath(actor, [obstacle], [leg(1, 1), leg(1, 0, 1)]);
  assert.ok(result.firstHit);
  near(result.firstHit.time, 1);
  near(result.end.x, 1);
  near(result.end.y, 1);
});

test("path report identifies the earliest of multiple obstacles", () => {
  const actor = disc(0, 0, 0.5);
  const obstacles = [disc(4, 0, 0.5), disc(2, 0, 0.5)];
  const result = assessPath(actor, obstacles, [leg(4, 1)]);
  assert.ok(result.firstHit);
  assert.equal(result.firstHit.obstacleIndex, 1);
  near(result.firstHit.time, 1);
});

test("clear recorded path reports its actual endpoint and duration", () => {
  const result = assessPath(disc(0, 0), [disc(0, 8)], [
    leg(0.5, 4, 0),
    leg(2, 0, -2)
  ]);
  assert.equal(result.firstHit, null);
  near(result.duration, 2.5);
  near(result.end.x, 2);
  near(result.end.y, -4);
});

test("malformed recorded duration or velocity is rejected", () => {
  const a = disc(0, 0);
  for (const invalid of [-1, NaN, Infinity]) {
    assert.throws(() => assessPath(a, [], [leg(invalid)]), RangeError);
  }
  assert.throws(() => assessPath(a, [], [leg(1, Infinity, 0)]), RangeError);
});

test("assessment does not mutate the provided recorded data", () => {
  const a = Object.freeze(disc(0, 0));
  const obstacles = Object.freeze([Object.freeze(disc(6, 0))]);
  const legs = Object.freeze([Object.freeze(leg(1, 1, 1))]);
  const result = assessPath(a, obstacles, legs);
  near(result.end.x, 1);
  near(result.end.y, 1);
  assert.deepEqual(a, disc(0, 0));
  assert.deepEqual(obstacles, [disc(6, 0)]);
  assert.deepEqual(legs, [leg(1, 1, 1)]);
});

// Recorded motion is immutable and predetermined. Render rates only group fixed
// simulation ticks, never supply positions or change the recording. The results
// record first contact and final state, not commands for any external program.
function replay(renderHz) {
  const simHz = 120;
  const dt = 1 / simHz;
  const totalTicks = 2 * simHz;
  const journal = [
    { endTick: 36, vx: 0, vy: 0 },
    { endTick: totalTicks, vx: 8, vy: 0 }
  ];
  let tick = 0;
  let actor = disc(-4, 0, 0.25);
  const obstacle = disc(0, 0, 0.25);
  let first = null;
  for (let frame = 1; frame <= 2 * renderHz; frame++) {
    // Use integer tick counts to avoid different floating accumulator decisions
    // for the same elapsed time.
    const expectedTicks = Math.floor(frame * simHz / renderHz);
    while (tick < expectedTicks) {
      const row = journal.find(entry => tick < entry.endTick);
      const result = assessPath(actor, [obstacle], [leg(dt, row.vx, row.vy)]);
      if (first === null && result.firstHit !== null) {
        first = { tick: tick + 1, time: tick * dt + result.firstHit.time };
      }
      actor = { ...actor, ...result.end };
      tick++;
    }
  }
  return { tick, end: { x: actor.x, y: actor.y }, first };
}

test("fixed-step prerecorded replay is identical at 30/60/144 renderer Hz", () => {
  const a = replay(30);
  const b = replay(60);
  const c = replay(144);
  assert.deepEqual(a, b);
  assert.deepEqual(a, c);
  assert.equal(a.tick, 240);
  assert.ok(a.first);
  assert.equal(a.first.tick, 89);
  near(a.first.time, 0.7375);
  near(a.end.x, 9.6);
  near(a.end.y, 0);
});
