// 只启动断网的 Electron 测试窗口，使用合成账号和内存设置。
import { _electron as electron, expect } from "@playwright/test";
import { resolve } from "node:path";
import { mkdir } from "node:fs/promises";
const env = { ...process.env, FIXTURE_NO_UPDATE: "1" };
delete env.ELECTRON_RUN_AS_NODE;
const dir = resolve("artifacts/screenshots");
await mkdir(dir, { recursive: true });
const application = await electron.launch({
  executablePath: resolve("node_modules/electron/dist/electron.exe"),
  args: [
    resolve("tests/fixtures/renderer-main.cjs"),
    "--appearance",
    "--history",
  ],
  env,
});
const report = {
  isolatedFixture: true,
  realClientWrites: false,
  checks: [],
  errors: [],
};
try {
  const page = await application.firstWindow();
  page.setDefaultTimeout(5000);
  page.on("pageerror", (err) => report.errors.push(err.message));
  const button = (name) => page.getByRole("button", { name, exact: true });
  const toggle = (name) => page.getByRole("switch", { name, exact: true });
  const nav = (name) =>
    page.locator("#sidebar").getByRole("button", { name, exact: true }).click();
  const snap = async (name) => {
    await page.evaluate(async () => {
      await document.fonts.ready;
      await Promise.all(
        [...document.images].map((image) => image.decode().catch(() => {})),
      );
    });
    await page.screenshot({
      path: resolve(dir, name + ".png"),
      animations: "disabled",
    });
  };
  const resize = async (width, height) => {
    // Chromium 模拟视口不会同步更新 Windows 的可用标题栏区域，直接调整原生客户区。
    await application.evaluate(
      ({ BrowserWindow }, size) =>
        BrowserWindow.getAllWindows()[0].setContentSize(
          size.width,
          size.height,
        ),
      { width, height },
    );
    await page.waitForFunction(
      ({ width, height }) =>
        Math.abs(window.innerWidth - width) <= 1 &&
        Math.abs(window.innerHeight - height) <= 1,
      { width, height },
    );
    await page.evaluate(
      () =>
        new Promise((resolve) =>
          requestAnimationFrame(() => requestAnimationFrame(() => resolve())),
        ),
    );
  };
  const color = () =>
    page
      .locator("body")
      .evaluate((node) => getComputedStyle(node).backgroundColor);
  const art = async (part) => {
    const current = await page
      .locator(".summit")
      .evaluate((node) => getComputedStyle(node).backgroundImage);
    expect(current).toContain("summit-" + part);
    const ratio = await page.evaluate(async (url) => {
      const image = new Image();
      image.src = url.slice(5, -2);
      await image.decode();
      return image.naturalWidth / image.naturalHeight;
    }, current);
    expect(ratio).toBeCloseTo(3, 1);
  };
  await page.emulateMedia({ colorScheme: "light", reducedMotion: "reduce" });
  await resize(1380, 900);
  await page.locator(".home-view").waitFor();
  await page.evaluate(() => localStorage.removeItem("pearljam-hex:sidebar"));
  await page.reload();
  await page.locator(".home-view").waitFor();
  await expect(page.locator(".brand-splash")).toHaveCount(0);
  await expect(page.locator(".sidebar-toggle")).toHaveAttribute(
    "aria-expanded",
    "true",
  );
  const initial = await page.evaluate(
    async () => (await window.assistant.getState()).data,
  );
  await expect(button("查看实时对局")).toBeVisible();
  await page.evaluate(() =>
    window.rendererFixture.state({
      status: "disconnected",
      phase: "None",
      platform: null,
      summoner: null,
    }),
  );
  await expect(button("浏览英雄数据")).toBeVisible();
  await art("day");
  const light = await color();
  await snap("home-light");
  await page.emulateMedia({ colorScheme: "dark", reducedMotion: "reduce" });
  await art("night");
  await expect.poll(color).not.toBe(light);
  await snap("home-dark");
  await page.keyboard.press("Control+,");
  await expect(page.getByRole("dialog", { name: "设置" })).toBeVisible();
  await expect(button("跟随系统")).toHaveAttribute("aria-pressed", "true");
  await button("浅色").click();
  await expect(page.locator("html")).toHaveAttribute(
    "data-appearance",
    "light",
  );
  await expect.poll(color).toBe(light);
  await art("day");
  await snap("settings-appearance");
  await button("关于").click();
  await snap("settings-about");
  await button("通用").click();
  await button("深色").click();
  await page.emulateMedia({ colorScheme: "light", reducedMotion: "reduce" });
  await art("night");
  await button("跟随系统").click();
  await expect.poll(color).toBe(light);
  await page.keyboard.press("Escape");
  await expect(page.getByRole("dialog")).toHaveCount(0);
  report.checks.push(
    "跟随系统可动态切换日夜插画，手动浅色和深色优先，减少动态效果时跳过启动画面",
  );
  await button("搜索召唤师").focus();
  await page.keyboard.press("Control+k");
  const search = page.locator(".search-pane input");
  await expect(search).toBeFocused();
  await page.keyboard.press("Shift+Tab");
  expect(
    await page.evaluate(
      () => !!document.activeElement?.closest('[role="dialog"]'),
    ),
  ).toBe(true);
  await page.keyboard.press("Escape");
  await expect(button("搜索召唤师")).toBeFocused();
  await page.keyboard.press("Control+b");
  await expect(button("展开侧栏")).toBeVisible();
  await page.reload();
  await expect(button("展开侧栏")).toBeVisible();
  await button("展开侧栏").click();
  report.checks.push(
    "Ctrl+, 与 Ctrl+K 弹窗焦点和 Esc 返回，Ctrl+B 侧栏偏好重载后保留",
  );
  await toggle("自动接受对局").click();
  await expect(toggle("标题栏自动接受开关")).toHaveAttribute(
    "aria-checked",
    "true",
  );
  await toggle("标题栏自动接受开关").click();
  await expect(toggle("自动接受对局")).toHaveAttribute("aria-checked", "false");
  await toggle("结算后自动回房").click();
  await button("自动化").click();
  await expect(toggle("结算后自动回到房间")).toHaveAttribute(
    "aria-checked",
    "true",
  );
  await expect(toggle("自动跳过赞誉")).toBeDisabled();
  await expect(toggle("自动匹配")).toHaveAttribute("aria-checked", "false");
  await toggle("结算后自动回到房间").click();
  await button("首页").click();
  await expect(toggle("结算后自动回房")).toHaveAttribute(
    "aria-checked",
    "false",
  );
  report.checks.push(
    "首页回房与自动化开关联动，跳过赞誉无需再开启，未改变自动匹配",
  );
  await page.evaluate(() =>
    window.rendererFixture.state({
      phase: "Lobby",
      freeChest: { status: "idle", area: null, enabled: false },
    }),
  );
  await expect(button("查看我的战绩")).toBeVisible();
  await button("每日宝箱").click();
  const chest = toggle("自动领取免费宝箱");
  await expect(page.locator(".chest-panel")).toContainText("右上角的「登录」");
  await expect(chest).toBeDisabled();
  await expect(button("登录官网")).toBeDisabled();
  await page.getByLabel("宝箱领取大区").selectOption("1");
  await page.evaluate(() =>
    window.rendererFixture.state({ message: "空闲大厅" }),
  );
  await expect(button("登录官网")).toBeEnabled();
  await snap("chest-login");
  await resize(1040, 700);
  await page.emulateMedia({ colorScheme: "dark", reducedMotion: "reduce" });
  await expect.poll(color).not.toBe(light);
  const chestFits = () =>
    page
      .locator(".chest-panel")
      .evaluate((panel) =>
        [
          panel,
          ...panel.querySelectorAll(".chest-info,.chest-actions,.chest-notice"),
        ].every(
          (el) =>
            el.clientWidth >= el.scrollWidth - 1 &&
            el.getBoundingClientRect().right <= innerWidth,
        ),
      );
  expect(await chestFits()).toBe(true);
  await snap("chest-compact-dark");
  await page.evaluate(() =>
    window.rendererFixture.state({
      freeChest: { status: "opening", area: 1, enabled: false },
    }),
  );
  await expect(page.locator(".chest-panel")).toContainText(
    "「欢迎」后的「登录」",
  );
  await expect(chest).toBeDisabled();
  expect(await chestFits()).toBe(true);
  await page.evaluate(() =>
    window.rendererFixture.state({
      freeChest: { status: "login", area: 1, enabled: false },
    }),
  );
  await expect(button("登录道聚城")).toBeVisible();
  await expect(button("重登官网")).toBeVisible();
  await expect(button("只检查资格")).toBeEnabled();
  await expect(chest).toBeDisabled();
  expect(await chestFits()).toBe(true);
  await snap("chest-login-unconfirmed");
  await button("只检查资格").click();
  await expect(chest).toHaveAttribute("aria-checked", "false");
  await expect(page.locator(".chest-panel")).toContainText("今日可领取 1 次");
  await page.evaluate(() =>
    window.rendererFixture.state({
      freeChest: { status: "linked", area: 1, enabled: false },
    }),
  );
  await button("登录道聚城").click();
  await expect(chest).toHaveAttribute("aria-checked", "false");
  await expect(page.locator(".chest-panel")).toContainText("今日可领取 1 次");
  await page.evaluate(() =>
    window.rendererFixture.state({
      freeChest: { status: "idle", area: null, enabled: false },
    }),
  );
  await page.getByLabel("宝箱领取大区").selectOption("1");
  await button("登录官网").click();
  await expect(chest).toHaveAttribute("aria-checked", "false");
  await expect(page.locator(".chest-panel")).toContainText("今日可领取 1 次");
  await chest.click();
  await expect(chest).toHaveAttribute("aria-checked", "true");
  await expect(page.locator(".chest-panel")).toContainText(
    "今日已领取 40 蓝色精萃",
  );
  expect(await chestFits()).toBe(true);
  await expect(button("只检查资格")).toHaveCount(0);
  await snap("chest-claimed");
  await chest.click();
  await button("退出登录").click();
  await button("确认退出").click();
  await expect(button("登录官网")).toBeDisabled();
  await page.evaluate(() =>
    window.rendererFixture.state({
      freeChest: { status: "pending", area: 14, enabled: true },
    }),
  );
  await expect(page.locator(".chest-panel")).toContainText("不会重复提交");
  await expect(button("重新检查并领取")).toHaveCount(0);
  expect(await chestFits()).toBe(true);
  await button("核对剩余次数").click();
  await page.emulateMedia({ colorScheme: "light", reducedMotion: "reduce" });
  await resize(1380, 900);
  await expect(page.locator(".chest-panel")).toContainText("不会重复提交");
  await page.evaluate(() =>
    window.rendererFixture.state({ freeChest: undefined }),
  );
  await expect(chest).toBeDisabled();
  report.checks.push(
    "宝箱用隔离服务验证选区、官网与道聚城入口、只检查资格、开关、回执和退出，未知回执不重试",
  );
  await button("首页").click();
  await page.evaluate((s) => window.rendererFixture.state(s), initial);
  await button("查看实时对局").click();
  await expect(page.locator(".live-card").first()).toBeVisible();
  report.checks.push(
    "首页按断开、大厅、对局状态切换动作，快捷控制与标题栏双向同步",
  );
  const assertLayout = async (name) => {
    const layout = await page.evaluate(() => {
      const bad = [];
      const selectors =
        ".app-shell,.page-body,.title-bar,.title-controls,.panel,.setting-row,.hw-layout,.hw-content,.hw-match,.mc-overview,.mc-row,.hw-profile,.live-view,.home-controls,.home-links,.home-link,.summit-actions,.data-layout,.data-detail,.settings-body";
      for (const element of document.querySelectorAll(selectors)) {
        if (
          element.clientWidth &&
          element.scrollWidth > element.clientWidth + 2
        )
          bad.push([
            element.className,
            element.scrollWidth,
            element.clientWidth,
          ]);
      }
      const control = document
        .querySelector(".title-controls")
        .getBoundingClientRect();
      const title = navigator.windowControlsOverlay?.getTitlebarAreaRect();
      return {
        bad,
        right: Math.round(window.innerWidth - control.right),
        safeMargin: title?.width
          ? window.innerWidth - title.width - title.x + 8
          : 138,
        overlayMode: matchMedia("(display-mode: window-controls-overlay)")
          .matches,
      };
    });
    if (layout.bad.length || layout.right < layout.safeMargin)
      throw Error(name + " 排版越界 " + JSON.stringify(layout));
  };
  for (const [width, height] of [
    [1380, 900],
    [1040, 700],
  ]) {
    await resize(width, height);
    for (const name of [
      "首页",
      "战绩查询",
      "实时对局",
      "自动化",
      "工具集",
      "英雄数据",
    ]) {
      await nav(name);
      if (name === "战绩查询") {
        if (width === 1380) await button("查看单局详情").click();
        await expect(page.locator(".hw-match-detail")).toBeVisible();
        await expect(page.locator("button.mc-row").first()).toBeVisible();
        await expect(page.locator(".hw-match")).not.toContainText(
          /参团\s+\d{3,}%/,
        );
      }
      if (name === "英雄数据")
        await page.locator(".hero-rank-row").first().click();
      await page.evaluate(
        () =>
          new Promise((resolve) =>
            requestAnimationFrame(() => requestAnimationFrame(() => resolve())),
          ),
      );
      await assertLayout(width + " " + name);
      if (width === 1040) await snap("compact-" + name);
    }
    await nav("设置");
    for (const item of await page.locator(".settings-nav button").all()) {
      await item.click();
      await assertLayout(width + " 设置");
    }
    await button("关闭设置").click();
    report.checks.push(
      width +
        "×" +
        height +
        " 展开侧栏，六个页面和全部设置无横向溢出，已为窗口按钮留白",
    );
  }
  await button("收起侧栏").click();
  await nav("首页");
  await assertLayout("窄窗口折叠侧栏");
  await snap("home-compact");
} catch (error) {
  report.errors.push(error.message);
} finally {
  await application.close();
}
console.log(JSON.stringify(report));
if (report.errors.length) process.exitCode = 1;
