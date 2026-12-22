"use strict";

const assert = require("node:assert/strict");
const path = require("node:path");
const { _electron: electron } = require("playwright-core");

async function main() {
  const projectRoot = path.join(__dirname, "..");
  const launchEnvironment = {
    ...process.env,
    APRILGRID_STATIC_PAGE_PATH: path.join(projectRoot, "src", "renderer", "index.html"),
    ELECTRON_DISABLE_SECURITY_WARNINGS: "true"
  };
  delete launchEnvironment.ELECTRON_RUN_AS_NODE;

  const electronApp = await electron.launch({
    args: [path.join(__dirname, "fixtures", "static-page-main.cjs")],
    env: launchEnvironment
  });

  try {
    const window = await electronApp.firstWindow();
    await window.waitForLoadState("domcontentloaded");

    assert.equal(await window.title(), "Screen AprilGrid");
    assert.equal(await window.locator("html").getAttribute("lang"), "en");
    assert.equal(
      await window.evaluate(() => typeof window.aprilGridDesktop),
      "undefined"
    );
    await window.locator("#target g").waitFor();
    assert.ok(await window.locator("#target rect").count() > 100);
    assert.ok(Number(await window.locator("#native-width-px").inputValue()) > 0);
    assert.equal(await window.locator("#target-specification").inputValue(), "kalibr36h11");
    assert.equal(await window.locator("#target").getAttribute("data-specification"), "kalibr36h11");
    assert.match(await window.locator("#metric-spec").textContent(), /10 x 10/);

    await window.locator("#target-specification").selectOption("opencv36h11");
    assert.equal(await window.locator("#target").getAttribute("data-specification"), "opencv36h11");
    assert.match(await window.locator("#metric-spec").textContent(), /8 x 8/);
    assert.equal(await window.locator("#tag-pixels").getAttribute("step"), "40");

    await window.locator("#target-specification").selectOption("kalibr36h11");
    assert.equal(await window.locator("#target").getAttribute("data-specification"), "kalibr36h11");
    assert.equal(await window.locator("#tag-pixels").getAttribute("step"), "10");

    await window.getByLabel("Active screen width (mm)", { exact: true }).fill("600");
    await window.getByText("Estimated from display", { exact: true }).waitFor();
    assert.equal(await window.getByRole("button", { name: "Save YAML", exact: true }).isDisabled(), false);

    const guide = window.getByRole("complementary", { name: "Recording guides" });
    assert.equal(await guide.isVisible(), false);
    await window.getByRole("button", { name: "Fullscreen", exact: true }).click();
    await guide.waitFor();
    await window.evaluate(() => document.exitFullscreen());
    await guide.waitFor({ state: "hidden" });
  } finally {
    await electronApp.close();
  }
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
