(function () {
  "use strict";

  const STORAGE_KEY = "groundmap.project.v1";
  const math = window.GroundMath;

  const $ = (selector, parent = document) => parent.querySelector(selector);
  const $$ = (selector, parent = document) => Array.from(parent.querySelectorAll(selector));

  const elements = {
    projectName: $("#projectName"),
    saveState: $("#saveState"),
    pointCount: $("#pointCount"),
    boundaryStatus: $("#boundaryStatus"),
    levelRange: $("#levelRange"),
    tabs: $$(".tab"),
    panels: $$(".tab-panel"),
    captureStep: $("#captureStep"),
    captureTitle: $("#captureTitle"),
    captureMode: $("#captureMode"),
    captureHelp: $("#captureHelp"),
    anchorRow: $("#anchorRow"),
    anchorName: $("#anchorName"),
    anchorCoordinate: $("#anchorCoordinate"),
    chooseAnchorButton: $("#chooseAnchorButton"),
    pointForm: $("#pointForm"),
    pointLabel: $("#pointLabel"),
    pointReading: $("#pointReading"),
    pointDistance: $("#pointDistance"),
    directionField: $("#directionField"),
    distanceField: $("#distanceField"),
    directionButtons: $$(".direction-button"),
    nextPosition: $("#nextPosition"),
    nextCoordinate: $("#nextCoordinate"),
    addPointButton: $("#addPointButton"),
    boundaryActions: $("#boundaryActions"),
    undoPointButton: $("#undoPointButton"),
    closeBoundaryButton: $("#closeBoundaryButton"),
    fitMapButton: $("#fitMapButton"),
    surveyCanvas: $("#surveyCanvas"),
    mapEmpty: $("#mapEmpty"),
    pointList: $("#pointList"),
    surfacePointList: $("#surfacePointList"),
    surfaceCanvas: $("#surfaceCanvas"),
    surfaceEmpty: $("#surfaceEmpty"),
    dragHint: $("#dragHint"),
    viewButtons: $$("[data-view]"),
    exaggeration: $("#exaggeration"),
    exaggerationOutput: $("#exaggerationOutput"),
    highestLevel: $("#highestLevel"),
    lowestLevel: $("#lowestLevel"),
    surfaceRange: $("#surfaceRange"),
    targetReference: $("#targetReference"),
    targetHeight: $("#targetHeight"),
    targetTypes: $$('input[name="targetType"]'),
    slopeOptions: $("#slopeOptions"),
    slopeDirection: $("#slopeDirection"),
    slopeRate: $("#slopeRate"),
    fillCount: $("#fillCount"),
    cutCount: $("#cutCount"),
    okCount: $("#okCount"),
    adjustmentTable: $("#adjustmentTable"),
    adjustmentEmpty: $("#adjustmentEmpty"),
    exportAdjustmentsButton: $("#exportAdjustmentsButton"),
    dataButton: $("#dataButton"),
    dataDialog: $("#dataDialog"),
    exportJsonButton: $("#exportJsonButton"),
    importJsonInput: $("#importJsonInput"),
    exportCsvButton: $("#exportCsvButton"),
    newProjectButton: $("#newProjectButton"),
    editDialog: $("#editDialog"),
    editDialogTitle: $("#editDialogTitle"),
    editPointForm: $("#editPointForm"),
    editPointLabel: $("#editPointLabel"),
    editPointReading: $("#editPointReading"),
    deletePointButton: $("#deletePointButton"),
    toast: $("#toast"),
  };

  let project = loadProject();
  let selectedDirection = "right";
  let selectedPointId = project.points.at(-1)?.id || null;
  let activeTab = "survey";
  let surfaceView = "3d";
  let surfaceYaw = -0.7;
  let surfacePitch = 0.88;
  let toastTimer = null;
  let isChoosingAnchor = false;
  let dragState = null;

  function newProject() {
    const now = new Date().toISOString();
    return {
      version: 1,
      id: crypto.randomUUID ? crypto.randomUUID() : `project-${Date.now()}`,
      name: "My garden",
      createdAt: now,
      updatedAt: now,
      nextPointNumber: 1,
      points: [],
      boundary: [],
      boundaryClosed: false,
      boundaryRepair: null,
      target: {
        type: "level",
        referenceId: null,
        height: 0,
        direction: "right",
        rate: 10,
      },
    };
  }

  function normaliseProject(data) {
    math.validateProject(data);
    const fresh = newProject();
    const normalised = {
      ...fresh,
      ...data,
      name: String(data.name || "My garden").slice(0, 60),
      points: data.points.map((point, index) => ({
        id: String(point.id),
        number: Number(point.number) || index + 1,
        label: String(point.label || "").slice(0, 30),
        x: math.roundCoordinate(point.x),
        y: math.roundCoordinate(point.y),
        reading: Number(point.reading),
        kind: point.kind === "boundary" ? "boundary" : "measurement",
        createdAt: point.createdAt || new Date().toISOString(),
      })),
      boundary: [...data.boundary],
      boundaryClosed: Boolean(data.boundaryClosed),
      target: { ...fresh.target, ...(data.target || {}) },
    };
    const repair = data.boundaryRepair;
    normalised.boundaryRepair =
      repair &&
      normalised.boundary.includes(repair.previousId) &&
      normalised.boundary.includes(repair.nextId)
        ? {
            insertIndex: Number(repair.insertIndex) || 0,
            previousId: String(repair.previousId),
            nextId: String(repair.nextId),
          }
        : null;
    if (normalised.boundaryRepair) normalised.boundaryClosed = false;
    normalised.nextPointNumber = Math.max(
      Number(data.nextPointNumber) || 1,
      ...normalised.points.map((point) => point.number + 1),
    );
    if (!normalised.target.referenceId && normalised.points[0]) {
      normalised.target.referenceId = normalised.points[0].id;
    }
    return normalised;
  }

  function loadProject() {
    try {
      const saved = localStorage.getItem(STORAGE_KEY);
      return saved ? normaliseProject(JSON.parse(saved)) : newProject();
    } catch (error) {
      console.warn("Could not restore GroundMap project:", error);
      return newProject();
    }
  }

  function saveProject() {
    project.updatedAt = new Date().toISOString();
    localStorage.setItem(STORAGE_KEY, JSON.stringify(project));
    elements.saveState.innerHTML = '<span class="save-dot"></span> Saved on this phone';
  }

  function commit({ render = true } = {}) {
    saveProject();
    if (render) renderAll();
  }

  function pointName(point) {
    return point.label ? `${point.label} · P${point.number}` : `P${point.number}`;
  }

  function formatCoordinate(point) {
    return `${Number(point.x).toFixed(2)}, ${Number(point.y).toFixed(2)} m`;
  }

  function formatSigned(value, digits = 0) {
    const rounded = Number(value.toFixed(digits));
    if (Math.abs(rounded) < 10 ** -digits / 2) return `${digits ? rounded.toFixed(digits) : 0}`;
    return `${rounded > 0 ? "+" : ""}${digits ? rounded.toFixed(digits) : rounded}`;
  }

  function elevationFor(point) {
    return project.points.length ? math.groundElevation(project.points[0].reading, point.reading) : 0;
  }

  function elevationLabel(value) {
    if (Math.abs(value) <= 0.5) return "datum";
    return `${Math.abs(Math.round(value))} mm ${value > 0 ? "higher" : "lower"}`;
  }

  function pointById(id) {
    return project.points.find((point) => point.id === id) || null;
  }

  function boundaryPoints() {
    return project.boundary.map(pointById).filter(Boolean);
  }

  function activeAnchor() {
    if (!project.points.length) return null;
    if (project.boundaryRepair) {
      return pointById(project.boundaryRepair.previousId) || pointById(project.boundary.at(-1));
    }
    if (!project.boundaryClosed) {
      return pointById(project.boundary.at(-1)) || project.points.at(-1);
    }
    return pointById(selectedPointId) || project.points.at(-1);
  }

  function nextPointPosition() {
    const anchor = activeAnchor();
    if (!anchor || !selectedDirection || !Number(elements.pointDistance.value)) return null;
    try {
      return math.nextCoordinate(anchor, selectedDirection, elements.pointDistance.value);
    } catch {
      return null;
    }
  }

  function showToast(message) {
    clearTimeout(toastTimer);
    elements.toast.textContent = message;
    elements.toast.classList.add("is-visible");
    toastTimer = setTimeout(() => elements.toast.classList.remove("is-visible"), 2600);
  }

  function switchTab(tab) {
    activeTab = tab;
    elements.tabs.forEach((button) => button.classList.toggle("is-active", button.dataset.tab === tab));
    elements.panels.forEach((panel) => panel.classList.toggle("is-active", panel.id === `${tab}Panel`));
    if (tab === "survey") requestAnimationFrame(drawSurvey);
    if (tab === "surface") requestAnimationFrame(drawSurface);
    if (tab === "adjust") renderAdjustments();
    window.scrollTo({ top: 0, behavior: "smooth" });
  }

  function renderAll() {
    renderHeader();
    renderCapture();
    renderPointList();
    renderTargets();
    renderAdjustments();
    requestAnimationFrame(() => {
      drawSurvey();
      drawSurface();
    });
  }

  function renderHeader() {
    if (document.activeElement !== elements.projectName) elements.projectName.value = project.name;
    elements.pointCount.textContent = project.points.length;
    elements.boundaryStatus.textContent = project.boundaryRepair
      ? "Repairing"
      : project.boundaryClosed
        ? "Closed"
        : "Open";
    if (project.points.length > 1) {
      const elevations = project.points.map(elevationFor);
      const range = Math.max(...elevations) - Math.min(...elevations);
      elements.levelRange.textContent = `${Math.round(range)} mm`;
    } else {
      elements.levelRange.textContent = "—";
    }
  }

  function renderCapture() {
    const hasPoints = project.points.length > 0;
    const tracing = hasPoints && !project.boundaryClosed;
    const repairing = Boolean(project.boundaryRepair);
    const anchor = activeAnchor();

    elements.anchorRow.classList.toggle("is-hidden", !hasPoints);
    elements.directionField.classList.toggle("is-hidden", !hasPoints);
    elements.distanceField.classList.toggle("is-hidden", !hasPoints);
    elements.nextPosition.classList.toggle("is-hidden", !hasPoints);
    elements.fitMapButton.classList.toggle("is-hidden", !hasPoints);
    elements.mapEmpty.classList.toggle("is-hidden", hasPoints);
    elements.boundaryActions.classList.toggle("is-hidden", !tracing || repairing);
    elements.closeBoundaryButton.disabled = project.boundary.length < 3;
    elements.closeBoundaryButton.title =
      project.boundary.length < 3 ? "Add at least three corners first" : "Join the last corner back to the first";
    elements.undoPointButton.disabled = !project.boundary.length;
    elements.chooseAnchorButton.classList.toggle("is-hidden", !project.boundaryClosed);

    if (!hasPoints) {
      elements.captureStep.textContent = "Step 1 · Start";
      elements.captureTitle.textContent = "Set your first corner";
      elements.captureMode.textContent = "Perimeter";
      elements.captureHelp.textContent =
        "Put the staff on the ground at your starting corner and enter the ground-to-laser reading.";
      elements.addPointButton.textContent = "Save first point";
    } else if (repairing) {
      const nextCorner = pointById(project.boundaryRepair.nextId);
      elements.captureStep.textContent = "Perimeter repair";
      elements.captureTitle.textContent = "Replace the deleted corner";
      elements.captureMode.textContent = "Repair";
      elements.captureHelp.textContent =
        `Measure from the previous corner shown below. The replacement will be inserted before ${nextCorner ? pointName(nextCorner) : "the next corner"} and the perimeter will close again automatically.`;
      elements.addPointButton.textContent = "Save replacement corner";
    } else if (tracing) {
      elements.captureStep.textContent = `Step 2 · Corner ${project.boundary.length + 1}`;
      elements.captureTitle.textContent = "Trace the outside edge";
      elements.captureMode.textContent = "Perimeter";
      elements.captureHelp.textContent =
        "Face the plan on screen, tap the direction you walked, and enter the horizontal distance and receiver reading.";
      elements.addPointButton.textContent = "Add perimeter corner";
    } else {
      elements.captureStep.textContent = "Step 3 · Detail";
      elements.captureTitle.textContent = "Add an inside reading";
      elements.captureMode.textContent = "Interior";
      elements.captureHelp.textContent =
        "Select any known point as your starting position, then enter the direction and distance to the new reading.";
      elements.addPointButton.textContent = "Add measurement point";
    }

    if (anchor) {
      elements.anchorName.textContent = pointName(anchor);
      elements.anchorCoordinate.textContent = formatCoordinate(anchor);
    }

    elements.directionButtons.forEach((button) => {
      button.classList.toggle("is-selected", button.dataset.direction === selectedDirection);
    });

    const next = nextPointPosition();
    if (next) {
      elements.nextCoordinate.textContent = formatCoordinate(next);
      elements.nextPosition.classList.remove("is-hidden");
    } else if (hasPoints) {
      elements.nextCoordinate.textContent = "choose a direction and distance";
    }
  }

  function renderPointList() {
    const markup = pointListMarkup();
    elements.pointList.innerHTML = markup;
    elements.surfacePointList.innerHTML = markup;
  }

  function pointListMarkup() {
    if (!project.points.length) {
      return '<div class="table-empty">No measurements yet.</div>';
    }
    return project.points
      .map((point) => {
        const elevation = elevationFor(point);
        const levelClass = elevation > 0.5 ? "level-high" : elevation < -0.5 ? "level-low" : "level-even";
        const boundaryTag = project.boundary.includes(point.id) ? " · edge" : "";
        return `
          <button class="point-row ${point.id === selectedPointId ? "is-selected" : ""}" data-point-id="${escapeHtml(point.id)}" type="button">
            <span class="point-index">P${point.number}</span>
            <span class="point-info">
              <strong>${escapeHtml(point.label || `Point ${point.number}`)}</strong>
              <small>${formatCoordinate(point)}${boundaryTag}</small>
            </span>
            <span class="point-reading">
              <strong>${Math.round(point.reading)} mm</strong>
              <span class="${levelClass}">${elevationLabel(elevation)}</span>
            </span>
          </button>
        `;
      })
      .join("");
  }

  function renderTargets() {
    const previous = elements.targetReference.value;
    elements.targetReference.innerHTML = project.points.length
      ? project.points
          .map(
            (point) =>
              `<option value="${escapeHtml(point.id)}">${escapeHtml(pointName(point))}</option>`,
          )
          .join("")
      : '<option value="">Add a point first</option>';

    const referenceId =
      project.points.some((point) => point.id === project.target.referenceId)
        ? project.target.referenceId
        : project.points[0]?.id || "";
    project.target.referenceId = referenceId;
    elements.targetReference.value = referenceId || previous;
    elements.targetHeight.value = project.target.height;
    elements.slopeDirection.value = project.target.direction;
    elements.slopeRate.value = project.target.rate;
    elements.targetTypes.forEach((input) => {
      input.checked = input.value === project.target.type;
    });
    elements.slopeOptions.classList.toggle("is-hidden", project.target.type !== "slope");
  }

  function adjustmentRows() {
    return project.points.map((point) => ({
      point,
      ...math.adjustmentForPoint(point, project.points, project.target),
    }));
  }

  function renderAdjustments() {
    const rows = adjustmentRows();
    let fill = 0;
    let cut = 0;
    let okay = 0;
    rows.forEach(({ adjustment }) => {
      if (adjustment > 2) fill += 1;
      else if (adjustment < -2) cut += 1;
      else okay += 1;
    });
    elements.fillCount.textContent = fill;
    elements.cutCount.textContent = cut;
    elements.okCount.textContent = okay;
    elements.adjustmentEmpty.classList.toggle("is-hidden", rows.length > 0);
    elements.adjustmentTable.innerHTML = rows
      .map(({ point, actual, target, adjustment, targetReading }) => {
        const action =
          adjustment > 2
            ? { text: `Raise ${Math.round(adjustment)} mm`, className: "action-fill" }
            : adjustment < -2
              ? { text: `Lower ${Math.abs(Math.round(adjustment))} mm`, className: "action-cut" }
              : { text: "On target", className: "action-ok" };
        return `
          <tr>
            <td><strong>${escapeHtml(pointName(point))}</strong><small>${formatCoordinate(point)}</small></td>
            <td>${formatSigned(actual)} mm</td>
            <td>${formatSigned(target)} mm</td>
            <td><span class="action-pill ${action.className}">${action.text}</span></td>
            <td><strong>${Math.round(targetReading)} mm</strong><small>ground to laser</small></td>
          </tr>
        `;
      })
      .join("");
  }

  function addPoint(event) {
    event.preventDefault();
    const reading = Number(elements.pointReading.value);
    if (!Number.isFinite(reading) || reading < 0) {
      showToast("Enter a valid ground-to-laser reading.");
      elements.pointReading.focus();
      return;
    }

    let coordinate = { x: 0, y: 0 };
    if (project.points.length) {
      const anchor = activeAnchor();
      try {
        coordinate = math.nextCoordinate(anchor, selectedDirection, elements.pointDistance.value);
      } catch (error) {
        showToast(error.message);
        return;
      }
      const existing = project.points.find(
        (point) => Math.abs(point.x - coordinate.x) < 0.001 && Math.abs(point.y - coordinate.y) < 0.001,
      );
      if (existing) {
        showToast(`That position is already ${pointName(existing)}. Select it to update the reading.`);
        selectedPointId = existing.id;
        renderAll();
        return;
      }
    }

    const pendingRepair = project.boundaryRepair ? { ...project.boundaryRepair } : null;
    const point = {
      id: crypto.randomUUID ? crypto.randomUUID() : `p-${Date.now()}`,
      number: project.nextPointNumber++,
      label: elements.pointLabel.value.trim().slice(0, 30),
      x: coordinate.x,
      y: coordinate.y,
      reading,
      kind: project.boundaryClosed ? "measurement" : "boundary",
      createdAt: new Date().toISOString(),
    };

    project.points.push(point);
    if (pendingRepair) {
      project.boundary = math.insertBoundaryReplacement(project.boundary, pendingRepair, point.id);
      project.boundaryRepair = null;
      project.boundaryClosed = project.boundary.length >= 3;
    } else if (!project.boundaryClosed) {
      project.boundary.push(point.id);
    }
    if (!project.target.referenceId) project.target.referenceId = point.id;
    selectedPointId = point.id;
    elements.pointLabel.value = "";
    elements.pointReading.value = "";
    if (!elements.pointDistance.value && project.points.length > 1) elements.pointDistance.value = "1";
    commit();

    const elevation = elevationFor(point);
    showToast(
      pendingRepair
        ? `${pointName(point)} saved · perimeter repaired and closed.`
        : `${pointName(point)} saved · ${elevationLabel(elevation)}`,
    );
    setTimeout(() => elements.pointReading.focus({ preventScroll: true }), 30);
  }

  function closeBoundary() {
    if (project.boundary.length < 3) {
      showToast("Add at least three perimeter corners first.");
      return;
    }
    const polygon = boundaryPoints();
    const area = Math.abs(
      polygon.reduce((total, point, index) => {
        const next = polygon[(index + 1) % polygon.length];
        return total + point.x * next.y - next.x * point.y;
      }, 0) / 2,
    );
    if (area < 0.01) {
      showToast("The perimeter has no area. Check the directions and distances.");
      return;
    }
    project.boundaryClosed = true;
    project.boundaryRepair = null;
    selectedPointId = project.boundary[0];
    commit();
    showToast("Perimeter closed. Now add readings inside the garden.");
  }

  function undoBoundaryPoint() {
    if (project.boundaryClosed || project.boundaryRepair || !project.boundary.length) return;
    const pointId = project.boundary.pop();
    project.points = project.points.filter((point) => point.id !== pointId);
    selectedPointId = project.boundary.at(-1) || null;
    commit();
    showToast("Last perimeter point removed.");
  }

  function openEditPoint(pointId) {
    const point = pointById(pointId);
    if (!point) return;
    selectedPointId = point.id;
    elements.editDialog.dataset.pointId = point.id;
    elements.editDialogTitle.textContent = pointName(point);
    elements.editPointLabel.value = point.label;
    elements.editPointReading.value = point.reading;
    elements.deletePointButton.disabled = false;
    elements.deletePointButton.title = "";
    if (typeof elements.editDialog.showModal === "function") elements.editDialog.showModal();
    renderAll();
  }

  function saveEditedPoint(event) {
    event.preventDefault();
    const point = pointById(elements.editDialog.dataset.pointId);
    if (!point) return;
    const reading = Number(elements.editPointReading.value);
    if (!Number.isFinite(reading) || reading < 0) {
      showToast("Enter a valid receiver reading.");
      return;
    }
    point.label = elements.editPointLabel.value.trim().slice(0, 30);
    point.reading = reading;
    commit();
    elements.editDialog.close();
    showToast(`${pointName(point)} updated.`);
  }

  function deleteEditedPoint() {
    const point = pointById(elements.editDialog.dataset.pointId);
    if (!point) return;

    const isFirst = project.points[0]?.id === point.id;
    const isBoundary = project.boundary.includes(point.id);
    const wasClosed = project.boundaryClosed;
    const repair =
      isBoundary && wasClosed
        ? math.createBoundaryRepair(project.boundary, point.id)
        : isBoundary
          ? null
          : project.boundaryRepair;
    const effects = [];
    if (isFirst && project.points.length > 1) effects.push("the next point will become the new height datum");
    if (isBoundary && wasClosed) effects.push("the perimeter will open so you can measure a replacement corner");
    else if (isBoundary) effects.push("the open perimeter will be redrawn without this corner");
    const effectText = effects.length ? `\n\nThis means ${effects.join(" and ")}.` : "";
    if (!window.confirm(`Delete ${pointName(point)}?${effectText}`)) return;

    const oldPoints = [...project.points];
    const oldFirst = oldPoints[0] || null;
    const oldTarget = { ...project.target };
    const oldReference = oldPoints.find((candidate) => candidate.id === oldTarget.referenceId) || oldFirst;

    project.points = project.points.filter((candidate) => candidate.id !== point.id);
    project.boundary = project.boundary.filter((id) => id !== point.id);
    project.boundaryRepair = repair;
    if (repair) project.boundaryClosed = false;

    if (!project.points.length) {
      project.boundaryClosed = false;
      project.boundaryRepair = null;
      project.target = {
        type: "level",
        referenceId: null,
        height: 0,
        direction: "right",
        rate: 10,
      };
    } else {
      const newFirst = project.points[0];
      const datumShift = oldFirst ? math.groundElevation(oldFirst.reading, newFirst.reading) : 0;
      const referenceStillExists = project.points.some((candidate) => candidate.id === oldTarget.referenceId);

      if (referenceStillExists) {
        project.target.referenceId = oldTarget.referenceId;
        project.target.height = oldTarget.height - datumShift;
      } else {
        project.target.referenceId = newFirst.id;
        const targetAtNewReference = oldReference
          ? math.targetElevation(newFirst, oldTarget, oldReference)
          : oldTarget.height;
        project.target.height = targetAtNewReference - datumShift;
      }

      if (project.boundary.length < 3 || project.boundaryRepair) project.boundaryClosed = false;
    }

    selectedPointId = project.boundaryRepair?.previousId || project.points.at(-1)?.id || null;
    commit();
    elements.editDialog.close();
    if (project.boundaryRepair) {
      showToast("Corner deleted · measure its replacement from the highlighted previous corner.");
    } else {
      showToast(
        isFirst && project.points.length
          ? `Point deleted · P${project.points[0].number} is now the height datum.`
          : "Point deleted.",
      );
    }
  }

  function updateTarget() {
    project.target = {
      type: elements.targetTypes.find((input) => input.checked)?.value || "level",
      referenceId: elements.targetReference.value || project.points[0]?.id || null,
      height: math.finiteNumber(elements.targetHeight.value),
      direction: elements.slopeDirection.value,
      rate: Math.max(0, math.finiteNumber(elements.slopeRate.value)),
    };
    saveProject();
    renderTargets();
    renderAdjustments();
  }

  function canvasSize(canvas) {
    const rect = canvas.getBoundingClientRect();
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const width = Math.max(1, Math.round(rect.width));
    const height = Math.max(1, Math.round(rect.height));
    const pixelWidth = Math.round(width * dpr);
    const pixelHeight = Math.round(height * dpr);
    if (canvas.width !== pixelWidth || canvas.height !== pixelHeight) {
      canvas.width = pixelWidth;
      canvas.height = pixelHeight;
    }
    const context = canvas.getContext("2d");
    context.setTransform(dpr, 0, 0, dpr, 0, 0);
    context.clearRect(0, 0, width, height);
    return { context, width, height, dpr };
  }

  function mapTransform(points, width, height, padding = 42) {
    const measuredBounds = math.bounds(points);
    const usableWidth = Math.max(1, width - padding * 2);
    const usableHeight = Math.max(1, height - padding * 2);
    const scale = Math.min(usableWidth / measuredBounds.width, usableHeight / measuredBounds.height);
    const drawnWidth = measuredBounds.width * scale;
    const drawnHeight = measuredBounds.height * scale;
    const offsetX = (width - drawnWidth) / 2 - measuredBounds.minX * scale;
    const offsetY = (height - drawnHeight) / 2 + measuredBounds.maxY * scale;
    return {
      scale,
      worldToScreen(point) {
        return { x: point.x * scale + offsetX, y: -point.y * scale + offsetY };
      },
      screenToWorld(point) {
        return { x: (point.x - offsetX) / scale, y: -(point.y - offsetY) / scale };
      },
    };
  }

  function elevationColour(value, min, max, alpha = 1) {
    const span = Math.max(max - min, 1);
    const ratio = Math.max(0, Math.min(1, (value - min) / span));
    const stops = [
      [51, 125, 154],
      [185, 214, 108],
      [230, 108, 73],
    ];
    let a;
    let b;
    let local;
    if (ratio < 0.5) {
      a = stops[0];
      b = stops[1];
      local = ratio * 2;
    } else {
      a = stops[1];
      b = stops[2];
      local = (ratio - 0.5) * 2;
    }
    const colour = a.map((channel, index) => Math.round(channel + (b[index] - channel) * local));
    return `rgba(${colour[0]}, ${colour[1]}, ${colour[2]}, ${alpha})`;
  }

  function drawSurvey() {
    const { context, width, height } = canvasSize(elements.surveyCanvas);
    if (!project.points.length || width <= 1 || height <= 1) return;

    const transform = mapTransform(project.points, width, height);
    elements.surveyCanvas._plotTransform = transform;
    const elevations = project.points.map(elevationFor);
    const min = Math.min(...elevations);
    const max = Math.max(...elevations);
    const polygon = boundaryPoints();

    if (project.boundaryClosed && polygon.length >= 3) {
      context.beginPath();
      polygon.forEach((point, index) => {
        const screen = transform.worldToScreen(point);
        if (index === 0) context.moveTo(screen.x, screen.y);
        else context.lineTo(screen.x, screen.y);
      });
      context.closePath();
      context.fillStyle = "rgba(215, 255, 99, 0.16)";
      context.fill();
    }

    if (polygon.length > 1) {
      context.beginPath();
      if (project.boundaryRepair) {
        for (let index = 0; index < polygon.length; index += 1) {
          const point = polygon[index];
          const next = polygon[(index + 1) % polygon.length];
          const isMissingEdge =
            point.id === project.boundaryRepair.previousId && next.id === project.boundaryRepair.nextId;
          if (isMissingEdge) continue;
          const screen = transform.worldToScreen(point);
          const nextScreen = transform.worldToScreen(next);
          context.moveTo(screen.x, screen.y);
          context.lineTo(nextScreen.x, nextScreen.y);
        }
      } else {
        polygon.forEach((point, index) => {
          const screen = transform.worldToScreen(point);
          if (index === 0) context.moveTo(screen.x, screen.y);
          else context.lineTo(screen.x, screen.y);
        });
        if (project.boundaryClosed) context.closePath();
      }
      context.strokeStyle = "#17211b";
      context.lineWidth = 3;
      context.lineJoin = "round";
      context.stroke();
    }

    project.points.forEach((point) => {
      const screen = transform.worldToScreen(point);
      const elevation = elevationFor(point);
      const selected = point.id === selectedPointId;
      context.beginPath();
      context.arc(screen.x, screen.y, selected ? 10 : 8, 0, Math.PI * 2);
      context.fillStyle = elevationColour(elevation, min, max);
      context.fill();
      context.lineWidth = selected ? 4 : 2;
      context.strokeStyle = selected ? "#d7ff63" : "#fffef9";
      context.stroke();
      context.beginPath();
      context.arc(screen.x, screen.y, selected ? 12.5 : 10, 0, Math.PI * 2);
      context.lineWidth = 1.5;
      context.strokeStyle = "#17211b";
      context.stroke();

      context.font = "800 10px system-ui, sans-serif";
      context.textAlign = "center";
      context.textBaseline = "bottom";
      context.fillStyle = "#17211b";
      context.fillText(`P${point.number}`, screen.x, screen.y - 15);
    });
  }

  function selectPointFromCanvas(event) {
    if (!project.points.length) return;
    const rect = elements.surveyCanvas.getBoundingClientRect();
    const click = { x: event.clientX - rect.left, y: event.clientY - rect.top };
    const transform = elements.surveyCanvas._plotTransform;
    if (!transform) return;
    let nearest = null;
    let nearestDistance = 24;
    project.points.forEach((point) => {
      const screen = transform.worldToScreen(point);
      const distance = Math.hypot(screen.x - click.x, screen.y - click.y);
      if (distance < nearestDistance) {
        nearest = point;
        nearestDistance = distance;
      }
    });
    if (!nearest) return;
    selectedPointId = nearest.id;
    isChoosingAnchor = false;
    renderAll();
    if (project.boundaryClosed) showToast(`New measurements will start from ${pointName(nearest)}.`);
  }

  function createSurfaceCells() {
    const polygon = boundaryPoints();
    if (!project.boundaryClosed || polygon.length < 3) return { cells: [], polygon, elevations: [] };
    const measuredBounds = math.bounds(polygon);
    const longerSide = Math.max(measuredBounds.width, measuredBounds.height);
    const density = 26;
    const step = longerSide / density;
    const cols = Math.max(2, Math.ceil(measuredBounds.width / step));
    const rows = Math.max(2, Math.ceil(measuredBounds.height / step));
    const dx = measuredBounds.width / cols;
    const dy = measuredBounds.height / rows;
    const firstReading = project.points[0].reading;
    const cells = [];
    const elevations = project.points.map(elevationFor);

    for (let row = 0; row < rows; row += 1) {
      for (let col = 0; col < cols; col += 1) {
        const x0 = measuredBounds.minX + col * dx;
        const x1 = measuredBounds.minX + (col + 1) * dx;
        const y0 = measuredBounds.minY + row * dy;
        const y1 = measuredBounds.minY + (row + 1) * dy;
        const center = { x: (x0 + x1) / 2, y: (y0 + y1) / 2 };
        if (!math.pointInPolygon(center, polygon)) continue;
        const vertices = [
          { x: x0, y: y0, z: math.interpolateIDW(project.points, x0, y0, firstReading) },
          { x: x1, y: y0, z: math.interpolateIDW(project.points, x1, y0, firstReading) },
          { x: x1, y: y1, z: math.interpolateIDW(project.points, x1, y1, firstReading) },
          { x: x0, y: y1, z: math.interpolateIDW(project.points, x0, y1, firstReading) },
        ];
        const z = vertices.reduce((sum, vertex) => sum + vertex.z, 0) / vertices.length;
        elevations.push(z);
        cells.push({ vertices, center: { ...center, z } });
      }
    }
    return { cells, polygon, elevations, measuredBounds };
  }

  function drawSurface() {
    const { context, width, height } = canvasSize(elements.surfaceCanvas);
    const surface = createSurfaceCells();
    const ready = surface.cells.length > 0;
    elements.surfaceEmpty.classList.toggle("is-hidden", ready);
    elements.dragHint.classList.toggle("is-hidden", !ready || surfaceView !== "3d");

    if (!project.points.length) {
      elements.highestLevel.textContent = "—";
      elements.lowestLevel.textContent = "—";
      elements.surfaceRange.textContent = "—";
      return;
    }
    const measuredElevations = project.points.map(elevationFor);
    const min = Math.min(...measuredElevations);
    const max = Math.max(...measuredElevations);
    elements.highestLevel.textContent = `${formatSigned(max)} mm`;
    elements.lowestLevel.textContent = `${formatSigned(min)} mm`;
    elements.surfaceRange.textContent = `${Math.round(max - min)} mm`;
    if (!ready || width <= 1 || height <= 1) return;

    context.fillStyle = "#18231d";
    context.fillRect(0, 0, width, height);
    if (surfaceView === "plan") drawSurfacePlan(context, width, height, surface, min, max);
    else drawSurface3d(context, width, height, surface, min, max);
  }

  function drawSurfacePlan(context, width, height, surface, min, max) {
    const transform = mapTransform(surface.polygon, width, height, 35);
    surface.cells.forEach((cell) => {
      context.beginPath();
      cell.vertices.forEach((vertex, index) => {
        const screen = transform.worldToScreen(vertex);
        if (index === 0) context.moveTo(screen.x, screen.y);
        else context.lineTo(screen.x, screen.y);
      });
      context.closePath();
      context.fillStyle = elevationColour(cell.center.z, min, max);
      context.fill();
    });
    context.beginPath();
    surface.polygon.forEach((point, index) => {
      const screen = transform.worldToScreen(point);
      if (index === 0) context.moveTo(screen.x, screen.y);
      else context.lineTo(screen.x, screen.y);
    });
    context.closePath();
    context.lineWidth = 3;
    context.strokeStyle = "rgba(255,255,255,0.9)";
    context.stroke();
    drawSurfaceLabels(context, project.points, (point) => transform.worldToScreen(point), min, max);
  }

  function drawSurface3d(context, width, height, surface, min, max) {
    const measuredBounds = surface.measuredBounds;
    const centerX = (measuredBounds.minX + measuredBounds.maxX) / 2;
    const centerY = (measuredBounds.minY + measuredBounds.maxY) / 2;
    const exaggeration = Number(elements.exaggeration.value);

    function rawProject(vertex) {
      const dx = vertex.x - centerX;
      const dy = vertex.y - centerY;
      // Horizontal coordinates are metres while receiver-derived elevations are
      // millimetres. At 1×, preserve their true physical relationship.
      const dz = math.displayElevationMetres(vertex.z, exaggeration);
      const rotatedX = dx * Math.cos(surfaceYaw) - dy * Math.sin(surfaceYaw);
      const rotatedY = dx * Math.sin(surfaceYaw) + dy * Math.cos(surfaceYaw);
      return {
        x: rotatedX,
        y: rotatedY * Math.cos(surfacePitch) - dz * Math.sin(surfacePitch),
        depth: rotatedY * Math.sin(surfacePitch) + dz * Math.cos(surfacePitch),
      };
    }

    const projectedVertices = surface.cells.flatMap((cell) => cell.vertices.map(rawProject));
    const projectedBounds = math.bounds(projectedVertices);
    const scale = Math.min(
      (width - 56) / Math.max(projectedBounds.width, 0.1),
      (height - 70) / Math.max(projectedBounds.height, 0.1),
    );
    const offsetX = width / 2 - ((projectedBounds.minX + projectedBounds.maxX) / 2) * scale;
    const offsetY = height / 2 + ((projectedBounds.minY + projectedBounds.maxY) / 2) * scale;

    function projectVertex(vertex) {
      const projected = rawProject(vertex);
      return {
        x: projected.x * scale + offsetX,
        y: -projected.y * scale + offsetY,
        depth: projected.depth,
      };
    }

    const sortedCells = surface.cells
      .map((cell) => {
        const projected = cell.vertices.map(projectVertex);
        return {
          ...cell,
          projected,
          depth: projected.reduce((sum, vertex) => sum + vertex.depth, 0) / projected.length,
        };
      })
      .sort((a, b) => b.depth - a.depth);

    const glow = context.createRadialGradient(width * 0.5, height * 0.55, 10, width * 0.5, height * 0.55, width * 0.55);
    glow.addColorStop(0, "rgba(215,255,99,0.09)");
    glow.addColorStop(1, "rgba(24,35,29,0)");
    context.fillStyle = glow;
    context.fillRect(0, 0, width, height);

    sortedCells.forEach((cell) => {
      context.beginPath();
      cell.projected.forEach((point, index) => {
        if (index === 0) context.moveTo(point.x, point.y);
        else context.lineTo(point.x, point.y);
      });
      context.closePath();
      context.fillStyle = elevationColour(cell.center.z, min, max, 0.96);
      context.fill();
      context.lineWidth = 0.7;
      context.strokeStyle = "rgba(23,33,27,0.28)";
      context.stroke();
    });

    const labelProjector = (point) => projectVertex({ ...point, z: elevationFor(point) });
    drawSurfaceLabels(context, project.points, labelProjector, min, max);
  }

  function drawSurfaceLabels(context, points, projector, min, max) {
    points.forEach((point) => {
      const screen = projector(point);
      const elevation = elevationFor(point);
      context.beginPath();
      context.arc(screen.x, screen.y, 4.5, 0, Math.PI * 2);
      context.fillStyle = elevationColour(elevation, min, max);
      context.fill();
      context.lineWidth = 1.5;
      context.strokeStyle = "white";
      context.stroke();

      const label = `P${point.number} · ${formatSigned(elevation)} mm`;
      context.font = "800 10px system-ui, sans-serif";
      context.textAlign = "center";
      context.textBaseline = "middle";
      const labelWidth = context.measureText(label).width + 12;
      context.fillStyle = "rgba(23, 33, 27, 0.84)";
      context.fillRect(screen.x - labelWidth / 2, screen.y - 25, labelWidth, 17);
      context.fillStyle = "white";
      context.fillText(label, screen.x, screen.y - 16.5);
    });
  }

  function download(filename, content, type) {
    const blob = new Blob([content], { type });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement("a");
    anchor.href = url;
    anchor.download = filename;
    document.body.appendChild(anchor);
    anchor.click();
    anchor.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  function safeFilename(name) {
    return (
      name
        .trim()
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, "-")
        .replace(/^-|-$/g, "") || "groundmap"
    );
  }

  function csvEscape(value) {
    const text = String(value ?? "");
    return /[",\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
  }

  function measurementsCsv(includeAdjustments = false) {
    const header = ["Point", "Name", "X metres", "Y metres", "Ground to laser mm", "Ground vs P1 mm", "Perimeter"];
    if (includeAdjustments) header.push("Target elevation mm", "Adjustment mm", "Action", "Target receiver mm");
    const rows = project.points.map((point) => {
      const row = [
        `P${point.number}`,
        point.label,
        point.x,
        point.y,
        point.reading,
        Math.round(elevationFor(point) * 10) / 10,
        project.boundary.includes(point.id) ? "Yes" : "No",
      ];
      if (includeAdjustments) {
        const result = math.adjustmentForPoint(point, project.points, project.target);
        const action = result.adjustment > 2 ? "Raise/fill" : result.adjustment < -2 ? "Lower/cut" : "On target";
        row.push(
          Math.round(result.target * 10) / 10,
          Math.round(result.adjustment * 10) / 10,
          action,
          Math.round(result.targetReading * 10) / 10,
        );
      }
      return row;
    });
    return [header, ...rows].map((row) => row.map(csvEscape).join(",")).join("\r\n");
  }

  function exportJson() {
    const content = JSON.stringify(project, null, 2);
    download(`${safeFilename(project.name)}.groundmap.json`, content, "application/json");
    showToast("Project backup downloaded.");
  }

  function exportCsv(includeAdjustments = false) {
    const suffix = includeAdjustments ? "-setting-out" : "-measurements";
    download(`${safeFilename(project.name)}${suffix}.csv`, measurementsCsv(includeAdjustments), "text/csv;charset=utf-8");
    showToast("CSV downloaded.");
  }

  async function importJson(event) {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) return;
    try {
      const data = JSON.parse(await file.text());
      project = normaliseProject(data);
      selectedPointId = project.points.at(-1)?.id || null;
      commit();
      elements.dataDialog.close();
      showToast("Project restored and saved on this phone.");
    } catch (error) {
      showToast(`Could not open backup: ${error.message}`);
    }
  }

  function startNewProject() {
    if (!window.confirm("Start a new project? Download a backup first if you want to keep this survey.")) return;
    project = newProject();
    selectedPointId = null;
    selectedDirection = "right";
    commit();
    elements.dataDialog.close();
    switchTab("survey");
    showToast("New project started.");
  }

  function escapeHtml(value) {
    return String(value)
      .replaceAll("&", "&amp;")
      .replaceAll("<", "&lt;")
      .replaceAll(">", "&gt;")
      .replaceAll('"', "&quot;")
      .replaceAll("'", "&#039;");
  }

  function registerEvents() {
    elements.tabs.forEach((button) => button.addEventListener("click", () => switchTab(button.dataset.tab)));
    $$("[data-go-survey]").forEach((button) => button.addEventListener("click", () => switchTab("survey")));

    elements.projectName.addEventListener("input", () => {
      project.name = elements.projectName.value.trim() || "Untitled garden";
      saveProject();
    });
    elements.projectName.addEventListener("blur", renderHeader);

    elements.directionButtons.forEach((button) => {
      button.addEventListener("click", () => {
        selectedDirection = button.dataset.direction;
        renderCapture();
      });
    });
    elements.pointDistance.addEventListener("input", renderCapture);
    elements.pointForm.addEventListener("submit", addPoint);
    elements.closeBoundaryButton.addEventListener("click", closeBoundary);
    elements.undoPointButton.addEventListener("click", undoBoundaryPoint);
    elements.chooseAnchorButton.addEventListener("click", () => {
      isChoosingAnchor = true;
      showToast("Tap a point on the plan to measure from it.");
      elements.surveyCanvas.scrollIntoView({ behavior: "smooth", block: "center" });
    });
    elements.surveyCanvas.addEventListener("click", selectPointFromCanvas);
    elements.fitMapButton.addEventListener("click", drawSurvey);
    [elements.pointList, elements.surfacePointList].forEach((list) => {
      list.addEventListener("click", (event) => {
        const row = event.target.closest("[data-point-id]");
        if (row) openEditPoint(row.dataset.pointId);
      });
    });

    elements.viewButtons.forEach((button) => {
      button.addEventListener("click", () => {
        surfaceView = button.dataset.view;
        elements.viewButtons.forEach((candidate) => candidate.classList.toggle("is-active", candidate === button));
        drawSurface();
      });
    });
    elements.exaggeration.addEventListener("input", () => {
      elements.exaggerationOutput.textContent = `${elements.exaggeration.value}×`;
      drawSurface();
    });

    elements.surfaceCanvas.addEventListener("pointerdown", (event) => {
      if (surfaceView !== "3d") return;
      dragState = { x: event.clientX, y: event.clientY, yaw: surfaceYaw, pitch: surfacePitch };
      elements.surfaceCanvas.setPointerCapture(event.pointerId);
    });
    elements.surfaceCanvas.addEventListener("pointermove", (event) => {
      if (!dragState) return;
      surfaceYaw = dragState.yaw + (event.clientX - dragState.x) * 0.01;
      surfacePitch = Math.max(0.3, Math.min(1.35, dragState.pitch - (event.clientY - dragState.y) * 0.006));
      drawSurface();
    });
    const endDrag = () => {
      dragState = null;
    };
    elements.surfaceCanvas.addEventListener("pointerup", endDrag);
    elements.surfaceCanvas.addEventListener("pointercancel", endDrag);

    elements.targetTypes.forEach((input) => input.addEventListener("change", updateTarget));
    [elements.targetReference, elements.targetHeight, elements.slopeDirection, elements.slopeRate].forEach((input) =>
      input.addEventListener("change", updateTarget),
    );

    elements.dataButton.addEventListener("click", () => elements.dataDialog.showModal());
    $(".close-dialog").addEventListener("click", () => elements.dataDialog.close());
    elements.dataDialog.addEventListener("click", (event) => {
      if (event.target === elements.dataDialog) elements.dataDialog.close();
    });
    elements.exportJsonButton.addEventListener("click", exportJson);
    elements.exportCsvButton.addEventListener("click", () => exportCsv(false));
    elements.exportAdjustmentsButton.addEventListener("click", () => exportCsv(true));
    elements.importJsonInput.addEventListener("change", importJson);
    elements.newProjectButton.addEventListener("click", startNewProject);

    $(".close-edit-dialog").addEventListener("click", () => elements.editDialog.close());
    elements.editDialog.addEventListener("click", (event) => {
      if (event.target === elements.editDialog) elements.editDialog.close();
    });
    elements.editPointForm.addEventListener("submit", saveEditedPoint);
    elements.deletePointButton.addEventListener("click", deleteEditedPoint);

    let resizeTimer = null;
    window.addEventListener("resize", () => {
      clearTimeout(resizeTimer);
      resizeTimer = setTimeout(() => {
        drawSurvey();
        drawSurface();
      }, 80);
    });
  }

  registerEvents();
  renderAll();

  if ("serviceWorker" in navigator && (location.protocol === "https:" || location.hostname === "localhost")) {
    window.addEventListener("load", () => {
      navigator.serviceWorker.register("./sw.js").catch((error) => console.warn("Offline mode unavailable:", error));
    });
  }
})();
