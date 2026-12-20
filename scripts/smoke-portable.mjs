import { spawn } from "node:child_process";
import { once } from "node:events";
import { createServer } from "node:net";
import { resolve } from "node:path";
import { readFile } from "node:fs/promises";
import { chromium } from "@playwright/test";
import assert from "node:assert/strict";
import { smokeProfile } from "./smoke-profile.mjs";
const output = process.argv.includes("--preview") ? "dist/ui-preview" : "dist";
console.log("便携版测试目录", output);

const server = createServer();
await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
const port = server.address().port;
await new Promise((resolve) => server.close(resolve));
const env = { ...process.env };
const { version } = JSON.parse(await readFile("package.json", "utf8"));
delete env.ELECTRON_RUN_AS_NODE;
const child = spawn(
  resolve(output, `PearljamHex-${version}-x64-Portable.exe`),
  [
    `--remote-debugging-port=${port}`,
    `--user-data-dir=${await smokeProfile()}`,
  ],
  { env, windowsHide: true, stdio: "ignore" },
);
let browser, page;
try {
  let ready = false;
  // 便携包首次启动要先解压（约 180 MB，实测 39 秒），这里最多等 2 分钟。
  for (let attempt = 0; attempt < 240; attempt++) {
    try {
      const response = await fetch(`http://127.0.0.1:${port}/json/version`);
      if (response.ok) {
        ready = true;
        break;
      }
    } catch {}
    await new Promise((resolve) => setTimeout(resolve, 500));
  }
  assert(ready, "Portable app did not expose its local test port");
  browser = await chromium.connectOverCDP(`http://127.0.0.1:${port}`);
  for (let i = 0; i < 100 && !page; i++) {
    page = browser
      .contexts()
      .flatMap((context) => context.pages())
      .find((tab) => tab.url().endsWith("/out/renderer/index.html"));
    if (!page) await new Promise((resolve) => setTimeout(resolve, 100));
  }
  assert(page, "Portable main window missing");
  page.setDefaultTimeout(10000);
  await page.locator(".main-workspace").waitFor();
  const saved = await page.evaluate(() => window.assistant.getSettings());
  assert.equal(saved.data?.closeAction, "quit", "应用未打开隔离配置");
  assert.equal(saved.data?.autoCheckUpdate, false);
  await page.locator(".brand-splash").waitFor({ state: "detached" });
  const firstPage = await page
    .locator("#sidebar [aria-current=page]")
    .getAttribute("aria-label");
  assert.equal(firstPage, "首页", "隔离配置未启动到新版首页");
  await page.getByRole("button", { name: "首页", exact: true }).click();
  await page.locator(".home-view").waitFor();
  assert.equal(
    await page
      .getByRole("switch", { name: "结算后自动回房", exact: true })
      .getAttribute("aria-checked"),
    "false",
  );
  assert.match(
    await page.locator(".home-view").textContent(),
    /跳过赞誉，直接返回原房间/,
  );
  const iconReady = await page
    .locator(".side-brand img")
    .evaluate((node) => node.complete && node.naturalWidth > 0);
  assert(iconReady, "安装资源中的图标未加载");
  await page.getByRole("button", { name: "设置", exact: true }).click();
  for (const [label, name] of [
    ["深色", "dark"],
    ["浅色", "light"],
    ["跟随系统", "system"],
  ]) {
    await page.getByRole("button", { name: label, exact: true }).click();
    await page.locator("html[data-appearance=" + name + "]").waitFor();
    const saved = await page.evaluate(() => window.assistant.getSettings());
    assert.equal(saved.data?.appearance, name);
  }
  await page.getByRole("button", { name: "关于", exact: true }).click();
  const about = await page.locator(".about-brand strong small").innerText();
  const update = await page.evaluate(() => window.assistant.getUpdateState());
  assert.equal(about.trim(), `v${version}`, "关于页版本与构建版本不符");
  assert.equal(update.data?.current, version, "更新器版本与构建版本不符");
  assert.equal(update.data?.installable, false, "便携版不能静默安装更新");
  await page.getByRole("button", { name: "关闭设置" }).click();
  let connection;
  for (let attempt = 0; attempt < 60; attempt++) {
    connection = await page.evaluate(() => window.assistant.getState());
    if (
      connection.data &&
      (connection.data.region ||
        ["disconnected", "error"].includes(connection.data.status))
    )
      break;
    await new Promise((resolve) => setTimeout(resolve, 250));
  }
  assert(
    connection?.data && connection.data.status !== "searching",
    "Connection never left initial state",
  );
  const displays = await page.evaluate(() => window.assistant.getDisplays());
  const status = {
    version: update.data.current,
    installable: update.data.installable,
    firstPage,
    appearanceSwitch: true,
    iconReady,
    ok: connection.ok,
    status: connection.data.status,
    region: connection.data.region,
    ocrReady: displays.ok,
    displayCount: displays.data?.length,
  };
  assert(status.ok);
  assert(status.ocrReady);
  console.log(JSON.stringify({ portableLaunch: "passed", ...status }));
} finally {
  if (page && !page.isClosed()) await page.close().catch(() => {});
  await browser?.close().catch(() => {});
  if (child.exitCode === null) {
    await once(child, "exit", { signal: AbortSignal.timeout(15000) }).catch(
      () => {},
    );
    if (child.exitCode === null) child.kill();
  }
}
