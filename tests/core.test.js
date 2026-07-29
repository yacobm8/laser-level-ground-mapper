const assert = require("node:assert/strict");
const math = require("../core.js");

function closeTo(actual, expected, tolerance = 1e-9) {
  assert.ok(Math.abs(actual - expected) <= tolerance, `${actual} should be close to ${expected}`);
}

assert.deepEqual(math.nextCoordinate({ x: 1, y: 2 }, "up", 2.5), { x: 1, y: 4.5 });
assert.deepEqual(math.nextCoordinate({ x: 1, y: 2 }, "left", 0.75), { x: 0.25, y: 2 });
assert.throws(() => math.nextCoordinate({ x: 0, y: 0 }, "diagonal", 1), /direction/i);
assert.throws(() => math.nextCoordinate({ x: 0, y: 0 }, "up", 0), /greater than zero/i);

assert.equal(math.groundElevation(1325, 1300), 25);
assert.equal(math.groundElevation(1325, 1375), -50);
assert.equal(math.displayElevationMetres(150, 1), 0.15);
assert.equal(math.displayElevationMetres(-100, 4), -0.4);

const originalBoundary = ["p1", "p2", "p3", "p4"];
const middleRepair = math.createBoundaryRepair(originalBoundary, "p2");
assert.deepEqual(middleRepair, { insertIndex: 1, previousId: "p1", nextId: "p3" });
assert.deepEqual(
  math.insertBoundaryReplacement(["p1", "p3", "p4"], middleRepair, "replacement"),
  ["p1", "replacement", "p3", "p4"],
);
const firstRepair = math.createBoundaryRepair(originalBoundary, "p1");
assert.deepEqual(firstRepair, { insertIndex: 0, previousId: "p4", nextId: "p2" });
assert.deepEqual(
  math.insertBoundaryReplacement(["p2", "p3", "p4"], firstRepair, "replacement"),
  ["replacement", "p2", "p3", "p4"],
);

const lShape = [
  { x: 0, y: 0 },
  { x: 4, y: 0 },
  { x: 4, y: 2 },
  { x: 2, y: 2 },
  { x: 2, y: 5 },
  { x: 0, y: 5 },
];
assert.equal(math.pointInPolygon({ x: 1, y: 4 }, lShape), true);
assert.equal(math.pointInPolygon({ x: 3, y: 4 }, lShape), false);
assert.equal(math.pointInPolygon({ x: 2, y: 3 }, lShape), true);

const measured = [
  { id: "p1", x: 0, y: 0, reading: 1000 },
  { id: "p2", x: 2, y: 0, reading: 980 },
];
assert.equal(math.interpolateIDW(measured, 0, 0, 1000), 0);
assert.equal(math.interpolateIDW(measured, 2, 0, 1000), 20);
closeTo(math.interpolateIDW(measured, 1, 0, 1000), 10);

const level = { type: "level", height: 10, referenceId: "p1", direction: "right", rate: 10 };
assert.deepEqual(math.adjustmentForPoint(measured[1], measured, level), {
  actual: 20,
  target: 10,
  adjustment: -10,
  targetReading: 990,
});

const slope = { type: "slope", height: 0, referenceId: "p1", direction: "right", rate: 10 };
assert.equal(math.targetElevation(measured[1], slope, measured[0]), -20);

// Deleting/rebasing the first point should be able to preserve an absolute target.
// P2 is 20 mm above P1, so a target at P1 datum becomes -20 mm relative to P2.
const newDatumShift = math.groundElevation(measured[0].reading, measured[1].reading);
assert.equal(level.height - newDatumShift, -10);

assert.equal(
  math.validateProject({
    points: measured,
    boundary: ["p1", "p2"],
    boundaryClosed: false,
  }),
  true,
);
assert.throws(
  () => math.validateProject({ points: measured, boundary: ["missing"], boundaryClosed: false }),
  /missing point/i,
);

console.log("GroundMath tests passed.");
