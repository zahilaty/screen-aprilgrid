"use strict";

(() => {
  const core = window.AprilGridCore;
  const desktop = window.aprilGridDesktop || null;

  const workspace = document.getElementById("workspace");
  const target = document.getElementById("target");
  const targetSummary = document.getElementById("target-summary");
  const targetSpecInput = document.getElementById("target-specification");
  const screenWidthInput = document.getElementById("screen-width-mm");
  const nativeWidthInput = document.getElementById("native-width-px");
  const measuredTagInput = document.getElementById("measured-tag-mm");
  const autoFitInput = document.getElementById("auto-fit");
  const tagPixelsInput = document.getElementById("tag-pixels");
  const downloadButton = document.getElementById("download-yaml");
  const fullscreenButton = document.getElementById("fullscreen");
  const metricOutputMode = document.getElementById("metric-output-mode");
  const metricDpr = document.getElementById("metric-dpr");
  const metricTag = document.getElementById("metric-tag");
  const metricSpec = document.getElementById("metric-spec");
  const metricGrid = document.getElementById("metric-grid");
  const metricSource = document.getElementById("metric-source");
  const pixelStatus = document.getElementById("pixel-status");
  const elapsedTime = document.getElementById("elapsed-time");
  const resetStopwatchButton = document.getElementById("reset-stopwatch");

  let fullscreenActive = false;
  let nativeWidthIsAutomatic = true;
  let currentDisplayId = null;
  let currentDisplaySignature = null;
  let lastFullscreenSnapshot = null;
  let exportLayout = null;
  let stopwatchStart = 0;
  let stopwatchInterval;

  function inputNumber(input) {
    return core.asPositiveNumber(input.value);
  }

  function currentTargetSpec() {
    return core.getTargetSpec(targetSpecInput.value);
  }

  function browserDisplayInfo() {
    return {
      id: `browser:${window.screen.availLeft}:${window.screen.availTop}`,
      nativeWidth: Math.round(window.screen.width * window.devicePixelRatio),
      nativeHeight: Math.round(window.screen.height * window.devicePixelRatio),
      scaleFactor: window.devicePixelRatio,
      rotation: window.screen.orientation?.angle || 0
    };
  }

  function signatureForDisplay(display) {
    return [
      display.id,
      display.nativeWidth,
      display.nativeHeight,
      display.scaleFactor,
      display.rotation
    ].join(":");
  }

  function invalidateFullscreenSnapshot() {
    lastFullscreenSnapshot = null;
  }

  function selectExportLayout(layout) {
    const snapshotMatchesSpec = lastFullscreenSnapshot?.specId === layout.specId;
    if (fullscreenActive) {
      const snapshotMatchesDisplay = lastFullscreenSnapshot?.displaySignature
        === currentDisplaySignature;
      if (
        !snapshotMatchesDisplay
        || !snapshotMatchesSpec
        || layout.totalPixels >= lastFullscreenSnapshot.layout.totalPixels
      ) {
        lastFullscreenSnapshot = {
          displaySignature: currentDisplaySignature,
          specId: layout.specId,
          layout
        };
      }
      return { layout, mode: "Current fullscreen" };
    }

    if (
      lastFullscreenSnapshot?.displaySignature === currentDisplaySignature
      && snapshotMatchesSpec
    ) {
      return { layout: lastFullscreenSnapshot.layout, mode: "Last fullscreen" };
    }

    return { layout, mode: "Current window" };
  }

  function currentPhysicalTagSize(tagPixels) {
    return core.physicalTagSize({
      measuredTagMm: inputNumber(measuredTagInput),
      screenWidthMm: inputNumber(screenWidthInput),
      nativeWidthPx: inputNumber(nativeWidthInput),
      tagPixels
    });
  }

  function render() {
    const dpr = window.devicePixelRatio;
    const spec = currentTargetSpec();
    const tagPixels = autoFitInput.checked
      ? core.fitTagPixels(
        workspace.clientWidth * dpr,
        workspace.clientHeight * dpr,
        spec
      )
      : core.compatibleTagPixels(inputNumber(tagPixelsInput), spec);
    const layout = core.calculateLayout(tagPixels, spec);
    const output = selectExportLayout(layout);
    exportLayout = output.layout;

    tagPixelsInput.min = String(spec.minimumTagPixels);
    tagPixelsInput.step = String(spec.pixelStep);
    tagPixelsInput.value = String(layout.tagPixels);
    target.setAttribute("viewBox", `0 0 ${layout.totalPixels} ${layout.totalPixels}`);
    target.setAttribute("width", String(layout.totalPixels / dpr));
    target.setAttribute("height", String(layout.totalPixels / dpr));
    target.style.width = `${layout.totalPixels / dpr}px`;
    target.style.height = `${layout.totalPixels / dpr}px`;
    target.dataset.specification = spec.id;
    target.setAttribute(
      "aria-label",
      `6 by 6 ${spec.label} AprilGrid target with ${spec.borderModules}-module borders`
    );
    target.innerHTML = core.buildTargetMarkup(layout, spec);

    const physical = currentPhysicalTagSize(output.layout.tagPixels);
    const gridFactor = core.GRID_COLS + (core.GRID_COLS - 1) * core.TAG_SPACING;
    metricOutputMode.textContent = output.mode;
    metricDpr.textContent = dpr.toFixed(2);
    metricSpec.textContent = spec.detail;
    metricTag.textContent = physical.millimeters === null
      ? `${output.layout.tagPixels} px`
      : `${physical.millimeters.toFixed(2)} mm / ${output.layout.tagPixels} px`;
    metricGrid.textContent = physical.millimeters === null
      ? `${output.layout.gridPixels} x ${output.layout.gridPixels} px`
      : `${(physical.millimeters * gridFactor).toFixed(1)} x ${(physical.millimeters * gridFactor).toFixed(1)} mm`;
    metricSource.textContent = physical.source;
    metricSource.classList.toggle("source-warning", physical.source !== "Measured");
    downloadButton.disabled = physical.millimeters === null;
    targetSummary.textContent = `AprilTag 36h11 / 6 x 6 / ${spec.moduleCount} x ${spec.moduleCount} modules / spacing 0.30`;
    pixelStatus.textContent = `${layout.totalPixels} x ${layout.totalPixels} device px | tag ${layout.tagPixels} px | border ${spec.borderModules}`;
  }

  function downloadInBrowser(yaml, fileName) {
    const blob = new Blob([yaml], { type: "text/yaml;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement("a");
    anchor.href = url;
    anchor.download = fileName;
    document.body.appendChild(anchor);
    anchor.click();
    anchor.remove();
    URL.revokeObjectURL(url);
  }

  async function saveYaml() {
    const spec = currentTargetSpec();
    const tagPixels = exportLayout?.tagPixels || inputNumber(tagPixelsInput);
    const physical = tagPixels === null ? null : currentPhysicalTagSize(tagPixels);
    if (physical === null || physical.millimeters === null) {
      return;
    }

    const yaml = core.createKalibrYaml(physical.millimeters);
    if (desktop) {
      await desktop.saveYaml(yaml, spec.id);
      return;
    }

    downloadInBrowser(yaml, spec.yamlFileName);
  }

  function updateStopwatch() {
    const elapsedSeconds = Math.floor((performance.now() - stopwatchStart) / 1000);
    const minutes = String(Math.floor(elapsedSeconds / 60)).padStart(2, "0");
    const seconds = String(elapsedSeconds % 60).padStart(2, "0");
    const time = `${minutes}:${seconds}`;
    if (elapsedTime.textContent !== time) {
      elapsedTime.textContent = time;
    }
  }

  function resetStopwatch() {
    stopwatchStart = performance.now();
    updateStopwatch();
  }

  function applyFullscreenState(enabled) {
    if (enabled && !fullscreenActive) {
      invalidateFullscreenSnapshot();
      resetStopwatch();
      stopwatchInterval = window.setInterval(updateStopwatch, 250);
    } else if (!enabled) {
      window.clearInterval(stopwatchInterval);
    }
    fullscreenActive = enabled;
    document.body.classList.toggle("target-only", enabled);
    fullscreenButton.setAttribute("aria-pressed", String(enabled));
    window.requestAnimationFrame(render);
  }

  async function toggleFullscreen() {
    if (desktop) {
      await desktop.setFullscreen(!fullscreenActive);
      return;
    }

    if (document.fullscreenElement) {
      await document.exitFullscreen();
    } else {
      await document.documentElement.requestFullscreen();
    }
  }

  function updateControlState() {
    invalidateFullscreenSnapshot();
    tagPixelsInput.disabled = autoFitInput.checked;
    render();
  }

  function applyDisplayInfo(display) {
    if (!display || !Number.isFinite(display.nativeWidth)) {
      return;
    }

    const nextDisplayId = String(display.id);
    const nextSignature = signatureForDisplay({ ...display, id: nextDisplayId });
    if (currentDisplaySignature !== null && nextSignature !== currentDisplaySignature) {
      const changedPhysicalDisplay = nextDisplayId !== currentDisplayId;
      invalidateFullscreenSnapshot();
      measuredTagInput.value = "";
      if (changedPhysicalDisplay) {
        screenWidthInput.value = "";
      }
      nativeWidthIsAutomatic = true;
    }

    currentDisplayId = nextDisplayId;
    currentDisplaySignature = nextSignature;
    if (nativeWidthIsAutomatic) {
      nativeWidthInput.value = String(display.nativeWidth);
    }
    render();
  }

  targetSpecInput.value = core.DEFAULT_TARGET_SPEC_ID;
  const initialBrowserDisplay = browserDisplayInfo();
  nativeWidthInput.value = String(initialBrowserDisplay.nativeWidth);
  if (!desktop) {
    currentDisplayId = initialBrowserDisplay.id;
    currentDisplaySignature = signatureForDisplay(initialBrowserDisplay);
  }
  [screenWidthInput, measuredTagInput]
    .forEach((input) => input.addEventListener("input", render));
  tagPixelsInput.addEventListener("input", () => {
    invalidateFullscreenSnapshot();
    render();
  });
  nativeWidthInput.addEventListener("input", () => {
    nativeWidthIsAutomatic = false;
    render();
  });
  autoFitInput.addEventListener("change", updateControlState);
  targetSpecInput.addEventListener("change", () => {
    invalidateFullscreenSnapshot();
    measuredTagInput.value = "";
    render();
  });
  downloadButton.addEventListener("click", () => {
    saveYaml().catch((error) => console.error("Unable to save YAML", error));
  });
  fullscreenButton.addEventListener("click", () => {
    toggleFullscreen().catch((error) => console.error("Unable to change fullscreen state", error));
  });
  resetStopwatchButton.addEventListener("click", resetStopwatch);
  window.addEventListener("resize", () => {
    if (!desktop) {
      applyDisplayInfo(browserDisplayInfo());
      return;
    }
    render();
  });

  if (desktop) {
    desktop.onFullscreenChanged(applyFullscreenState);
    desktop.onDisplayChanged(applyDisplayInfo);
    desktop.getDisplayInfo()
      .then(applyDisplayInfo)
      .catch((error) => console.error("Unable to read display information", error));
  } else {
    document.addEventListener("fullscreenchange", () => {
      applyFullscreenState(Boolean(document.fullscreenElement));
    });
  }

  render();
})();
