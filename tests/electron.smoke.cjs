"use strict";

const assert = require("node:assert/strict");
const path = require("node:path");
const { _electron: electron } = require("playwright-core");

const verifyDesktopWindowBehavior = process.argv.includes("--desktop");

async function isApplicationWindowFullscreen(electronApp) {
  return electronApp.evaluate(({ BrowserWindow }) => {
    const [window] = BrowserWindow.getAllWindows();
    if (!window) {
      throw new Error("The application window is not available");
    }
    return window.isFullScreen();
  });
}

async function main() {
  const projectRoot = path.join(__dirname, "..");
  const launchEnvironment = { ...process.env };
  delete launchEnvironment.ELECTRON_RUN_AS_NODE;
  launchEnvironment.ELECTRON_DISABLE_SECURITY_WARNINGS = "true";

  const executablePath = process.env.APRILGRID_EXECUTABLE_PATH;
  const launchOptions = {
    args: executablePath ? [] : [projectRoot],
    env: launchEnvironment
  };
  if (executablePath) {
    launchOptions.executablePath = executablePath;
  }

  const electronApp = await electron.launch(launchOptions);

  try {
    const window = await electronApp.firstWindow();
    await window.waitForLoadState("domcontentloaded");

    assert.equal(await window.title(), "Screen AprilGrid");
    assert.equal(
      await window.evaluate(() => typeof window.aprilGridDesktop?.getDisplayInfo),
      "function"
    );
    assert.equal(
      await window.evaluate(async () => {
        try {
          const response = await fetch("file:///etc/passwd");
          return response.ok;
        } catch {
          return false;
        }
      }),
      false
    );
    await window.locator("#target g").waitFor();
    assert.ok(await window.locator("#target rect").count() > 100);
    assert.ok(Number(await window.locator("#native-width-px").inputValue()) > 0);
    assert.equal(await window.locator("#target-specification").inputValue(), "kalibr36h11");
    assert.equal(await window.locator("#target").getAttribute("data-specification"), "kalibr36h11");

    await window.locator("#target-specification").selectOption("opencv36h11");
    assert.equal(await window.locator("#target").getAttribute("data-specification"), "opencv36h11");
    assert.match(await window.locator("#metric-spec").textContent(), /8 x 8/);
    await window.locator("#target-specification").selectOption("kalibr36h11");
    assert.equal(await window.locator("#target").getAttribute("data-specification"), "kalibr36h11");

    await window.locator("#screen-width-mm").fill("600");

    if (process.env.APRILGRID_UI_SCREENSHOT_PATH) {
      await electronApp.evaluate(async ({ BrowserWindow }) => {
        const [window] = BrowserWindow.getAllWindows();
        if (!window.isVisible()) {
          await new Promise((resolve) => window.once("show", resolve));
        }
      });
      const measuredTag = window.getByLabel("Measured tag edge (mm)", { exact: true });
      await measuredTag.fill("25");
      await measuredTag.blur();
      await window.screenshot({
        path: process.env.APRILGRID_UI_SCREENSHOT_PATH,
        animations: "disabled"
      });
      await measuredTag.clear();
    }

    await window.getByRole("button", { name: "Fullscreen", exact: true }).click();
    await window.locator("body.target-only").waitFor();
    assert.equal(await window.locator("#fullscreen").getAttribute("aria-pressed"), "true");
    assert.equal(await isApplicationWindowFullscreen(electronApp), true);
    const guide = window.getByRole("complementary", { name: "Recording guides" });
    await guide.getByRole("heading", { name: "Camera intrinsics 60–90 s" }).waitFor();
    await guide.getByRole("heading", { name: "Camera–IMU calibration 1–2 min" }).waitFor();

    // Native geometry and keyboard handling require a real desktop window manager.
    if (!verifyDesktopWindowBehavior) {
      return;
    }

    await window.waitForFunction(() => (
      window.innerWidth === window.screen.width
      && window.innerHeight === window.screen.height
    ));
    await window.evaluate(() => new Promise((resolve) => {
      window.requestAnimationFrame(() => window.requestAnimationFrame(resolve));
    }));
    const fullscreenTagPixels = Number(await window.locator("#tag-pixels").inputValue());
    const targetBounds = await window.locator("#target").boundingBox();
    const workspaceBounds = await window.locator("#workspace").boundingBox();
    const guideBounds = await guide.boundingBox();
    assert.ok(targetBounds.width <= workspaceBounds.width);
    assert.ok(targetBounds.height <= workspaceBounds.height);
    assert.ok(
      targetBounds.x + targetBounds.width <= guideBounds.x
      || targetBounds.y + targetBounds.height <= guideBounds.y
    );

    if (process.env.APRILGRID_SCREENSHOT_PATH) {
      await window.screenshot({
        path: process.env.APRILGRID_SCREENSHOT_PATH,
        animations: "disabled"
      });
    }

    await window.waitForFunction(() => document.getElementById("elapsed-time").textContent !== "00:00");
    await guide.getByRole("button", { name: "Reset timer" }).click();
    assert.equal(await guide.getByRole("timer").textContent(), "00:00");

    // Route Escape through Electron's native keyboard handling.
    await electronApp.evaluate(({ BrowserWindow }) => {
      const [window] = BrowserWindow.getAllWindows();
      window.webContents.sendInputEvent({ type: "keyDown", keyCode: "Escape" });
      window.webContents.sendInputEvent({ type: "keyUp", keyCode: "Escape" });
    });
    await window.locator("body:not(.target-only)").waitFor();
    assert.equal(await isApplicationWindowFullscreen(electronApp), false);
    assert.equal(await guide.isVisible(), false);
    await window.getByText("Last fullscreen", { exact: true }).waitFor();
    assert.match(
      await window.locator("#metric-tag").textContent(),
      new RegExp(`/ ${fullscreenTagPixels} px$`)
    );

    await window.locator("#measured-tag-mm").fill("25");
    await window.locator("#target-specification").selectOption("opencv36h11");
    assert.equal(await window.locator("#measured-tag-mm").inputValue(), "");
    await window.getByText("Current window", { exact: true }).waitFor();
  } finally {
    await electronApp.close();
  }
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
