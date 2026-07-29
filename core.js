(function (root, factory) {
  const api = factory();
  if (typeof module === "object" && module.exports) module.exports = api;
  root.GroundMath = api;
})(typeof globalThis !== "undefined" ? globalThis : this, function () {
  "use strict";

  const DIRECTIONS = {
    up: { x: 0, y: 1 },
    right: { x: 1, y: 0 },
    down: { x: 0, y: -1 },
    left: { x: -1, y: 0 },
  };

  function finiteNumber(value, fallback = 0) {
    const number = Number(value);
    return Number.isFinite(number) ? number : fallback;
  }

  function roundCoordinate(value) {
    return Math.round(finiteNumber(value) * 1000) / 1000;
  }

  function nextCoordinate(anchor, direction, distance) {
    const vector = DIRECTIONS[direction];
    if (!vector) throw new Error("Choose a direction.");
    const metres = finiteNumber(distance, NaN);
    if (!Number.isFinite(metres) || metres <= 0) throw new Error("Distance must be greater than zero.");
    return {
      x: roundCoordinate(anchor.x + vector.x * metres),
      y: roundCoordinate(anchor.y + vector.y * metres),
    };
  }

  function createBoundaryRepair(boundary, deletedId) {
    if (!Array.isArray(boundary) || boundary.length < 3) return null;
    const insertIndex = boundary.indexOf(deletedId);
    if (insertIndex < 0) return null;
    return {
      insertIndex,
      previousId: boundary[(insertIndex - 1 + boundary.length) % boundary.length],
      nextId: boundary[(insertIndex + 1) % boundary.length],
    };
  }

  function insertBoundaryReplacement(boundary, repair, newId) {
    if (!repair || !Array.isArray(boundary)) return [...boundary, newId];
    const updated = [...boundary];
    const index = Math.max(0, Math.min(Number(repair.insertIndex) || 0, updated.length));
    updated.splice(index, 0, newId);
    return updated;
  }

  function groundElevation(referenceReading, reading) {
    return finiteNumber(referenceReading) - finiteNumber(reading);
  }

  function displayElevationMetres(elevationMillimetres, exaggeration = 1) {
    return (finiteNumber(elevationMillimetres) / 1000) * Math.max(1, finiteNumber(exaggeration, 1));
  }

  function bounds(points) {
    if (!points.length) return { minX: -1, maxX: 1, minY: -1, maxY: 1, width: 2, height: 2 };
    const xs = points.map((point) => finiteNumber(point.x));
    const ys = points.map((point) => finiteNumber(point.y));
    const minX = Math.min(...xs);
    const maxX = Math.max(...xs);
    const minY = Math.min(...ys);
    const maxY = Math.max(...ys);
    return {
      minX,
      maxX,
      minY,
      maxY,
      width: Math.max(maxX - minX, 0.1),
      height: Math.max(maxY - minY, 0.1),
    };
  }

  function pointOnSegment(point, a, b, epsilon = 1e-7) {
    const cross = (point.y - a.y) * (b.x - a.x) - (point.x - a.x) * (b.y - a.y);
    if (Math.abs(cross) > epsilon) return false;
    const dot = (point.x - a.x) * (b.x - a.x) + (point.y - a.y) * (b.y - a.y);
    if (dot < -epsilon) return false;
    const squaredLength = (b.x - a.x) ** 2 + (b.y - a.y) ** 2;
    return dot <= squaredLength + epsilon;
  }

  function pointInPolygon(point, polygon) {
    if (!polygon || polygon.length < 3) return false;
    let inside = false;
    for (let i = 0, j = polygon.length - 1; i < polygon.length; j = i++) {
      const a = polygon[j];
      const b = polygon[i];
      if (pointOnSegment(point, a, b)) return true;
      const intersects =
        b.y > point.y !== a.y > point.y &&
        point.x < ((a.x - b.x) * (point.y - b.y)) / (a.y - b.y) + b.x;
      if (intersects) inside = !inside;
    }
    return inside;
  }

  function interpolateIDW(points, x, y, referenceReading, power = 2) {
    if (!points.length) return 0;
    let weighted = 0;
    let weights = 0;
    for (const point of points) {
      const distanceSquared = (x - point.x) ** 2 + (y - point.y) ** 2;
      const elevation = groundElevation(referenceReading, point.reading);
      if (distanceSquared < 1e-10) return elevation;
      const weight = 1 / Math.pow(distanceSquared, power / 2);
      weighted += elevation * weight;
      weights += weight;
    }
    return weights ? weighted / weights : 0;
  }

  function targetElevation(point, settings, referencePoint) {
    const base = finiteNumber(settings.height);
    if (settings.type !== "slope") return base;
    const vector = DIRECTIONS[settings.direction] || DIRECTIONS.up;
    const projection =
      (finiteNumber(point.x) - finiteNumber(referencePoint.x)) * vector.x +
      (finiteNumber(point.y) - finiteNumber(referencePoint.y)) * vector.y;
    return base - finiteNumber(settings.rate) * projection;
  }

  function adjustmentForPoint(point, points, settings) {
    if (!points.length) return null;
    const first = points[0];
    const referencePoint = points.find((candidate) => candidate.id === settings.referenceId) || first;
    const actual = groundElevation(first.reading, point.reading);
    const target = targetElevation(point, settings, referencePoint);
    const adjustment = target - actual;
    const targetReading = finiteNumber(first.reading) - target;
    return { actual, target, adjustment, targetReading };
  }

  function validateProject(project) {
    if (!project || typeof project !== "object") throw new Error("This file does not contain a project.");
    if (!Array.isArray(project.points) || !Array.isArray(project.boundary)) {
      throw new Error("The project file is missing its points or perimeter.");
    }
    const ids = new Set();
    project.points.forEach((point) => {
      if (!point || typeof point.id !== "string") throw new Error("A point has an invalid ID.");
      if (ids.has(point.id)) throw new Error("The project contains duplicate point IDs.");
      ids.add(point.id);
      ["x", "y", "reading"].forEach((key) => {
        if (!Number.isFinite(Number(point[key]))) throw new Error(`A point has an invalid ${key} value.`);
      });
    });
    if (project.boundary.some((id) => !ids.has(id))) {
      throw new Error("The perimeter refers to a missing point.");
    }
    if (project.boundaryClosed && project.boundary.length < 3) {
      throw new Error("A closed perimeter needs at least three corners.");
    }
    return true;
  }

  return {
    DIRECTIONS,
    adjustmentForPoint,
    bounds,
    createBoundaryRepair,
    displayElevationMetres,
    finiteNumber,
    groundElevation,
    interpolateIDW,
    insertBoundaryReplacement,
    nextCoordinate,
    pointInPolygon,
    pointOnSegment,
    roundCoordinate,
    targetElevation,
    validateProject,
  };
});
