// 实时对局十人版面的隔离冒烟：全部为合成数据，不连接真实客户端，无任何写入。
import { _electron as electron, expect } from "@playwright/test";
import { resolve } from "node:path";
import { mkdir } from "node:fs/promises";
const env = { ...process.env, FIXTURE_LIVE_FULL: "1", FIXTURE_NO_UPDATE: "1" };
delete env.ELECTRON_RUN_AS_NODE;
await mkdir("artifacts/screenshots", { recursive: true });
const application = await electron.launch({
  executablePath: resolve("node_modules/electron/dist/electron.exe"),
  args: [resolve("tests/fixtures/renderer-main.cjs"), "--history"],
  env,
});
const report = {
  isolatedFixture: true,
  realClientWrites: false,
  checks: [],
  errors: [],
};
/** 按卡片的 y 坐标分行，返回每行卡片数。 */
const rowsOf = (team) =>
  team.locator(".live-card").evaluateAll((cards) => {
    const rows = new Map();
    for (const card of cards) {
      const y = Math.round(card.getBoundingClientRect().top);
      rows.set(y, (rows.get(y) ?? 0) + 1);
    }
    return [...rows.values()];
  });
try {
  const page = await application.firstWindow();
  page.on("pageerror", (error) => report.errors.push(error.message));
  await page.setViewportSize({ width: 1380, height: 900 });
  await page.locator(".main-workspace").waitFor();
  await page.locator(".brand-splash-art").waitFor({ state: "detached" });
  await page.getByRole("button", { name: "实时对局", exact: true }).click();
  const teams = page.locator(".live-team");
  await expect(teams).toHaveCount(2);
  await expect(page.locator(".live-rank").first()).toContainText("黄金");
  await expect(page.locator(".live-match").first()).toBeVisible();

  const [first, second] = await Promise.all([
    teams.nth(0).boundingBox(),
    teams.nth(1).boundingBox(),
  ]);
  if (first.y + first.height > second.y) throw new Error("两队没有上下排列");
  expect(await rowsOf(teams.nth(0))).toEqual([5]);
  expect(await rowsOf(teams.nth(1))).toEqual([5]);
  report.checks.push("1380×900：两队上下排列，每队一行 5 张卡片");

  const widest = await page.locator(".page-body").evaluate((body) => ({
    scroll: body.scrollWidth,
    client: body.clientWidth,
  }));
  if (widest.scroll > widest.client) throw new Error("页面出现横向滚动");
  report.checks.push("页面没有横向滚动");

  const list = page.locator(".live-matches").first();
  const before = await list.evaluate((node) => {
    node.scrollTop = 200;
    return { top: node.scrollTop, height: node.clientHeight };
  });
  if (before.top <= 0 || before.height < 72)
    throw new Error("卡片内战绩无法滚动：" + JSON.stringify(before));
  report.checks.push("卡片内近期战绩可独立滚动");

  await expect(page.locator(".live-card[class*=premade-]")).toHaveCount(2);
  report.checks.push("预组队玩家显示彩色边框");
  await expect(
    page.getByRole("button", { name: "身份隐藏，无法查询", exact: true }),
  ).toBeDisabled();
  await expect(page.getByText("身份隐藏，不查询战绩")).toBeVisible();
  report.checks.push("隐藏身份不可点击，也不显示战绩");
  const cards = page.locator(".live-card");
  await expect(cards.nth(3).locator(".live-match")).toHaveCount(20);
  await expect(cards.nth(3).locator(".live-source")).toContainText("大区服务");
  await expect(cards.nth(4)).toContainText("无权查看战绩");
  await expect(cards.nth(4).locator(".live-source")).toHaveText(
    "与你同局本机 2 场",
  );
  await expect(
    cards.nth(4).locator(".shared-match.loss .live-match-kda"),
  ).toHaveText("7/1/17");
  await expect(
    cards.nth(4).locator(".shared-match").last().locator(".live-match-kda"),
  ).toHaveText("—");
  await expect(cards.nth(4).locator(".live-usage")).toHaveCount(0);
  await expect(cards.nth(5)).toContainText("暂无公开对局");
  await expect(cards.nth(6).locator(".live-source")).toContainText("本机缓存");
  await expect(cards.nth(9)).toContainText("资料暂不可用");
  await expect(cards.nth(9).locator(".live-match")).toHaveCount(0);
  await expect(teams.first().locator(".live-team-heading b")).toHaveAttribute(
    "title",
    "公开玩家近期同模式合计 60 场",
  );
  const calls = () => page.evaluate(() => window.rendererFixture.liveCalls());
  const lookups = (await calls()).filter((call) => call.startsWith("lookup:"));
  expect(lookups).toEqual([
    "lookup:合成玩家名字较长3#1003",
    "lookup:合成玩家名字较长9#1009",
  ]);
  expect(
    (await calls()).filter((call) => call.startsWith("history:")).sort(),
  ).toEqual(
    ["fixture-player", ...[1, 2, 3, 4, 5, 6, 8].map((i) => "fixture-full-" + i)]
      .map((id) => "history:" + id)
      .sort(),
  );
  report.checks.push(
    "完整公开 ID 仅精确匹配，异标签、匿名不查；同局与战绩分栏，不混入统计",
  );
  await page.screenshot({ path: "artifacts/screenshots/live-full-1380.png" });

  const dialog = page.getByRole("dialog", { name: "单局详情" });
  const close = dialog.getByRole("button", { name: "关闭单局详情" });
  const mockDetail = (opts) =>
    page.evaluate((args) => window.rendererFixture.nextDetail(args), opts);
  const origin = list.locator("button.live-match").nth(5);
  const rowTop = () => list.evaluate((node) => node.scrollTop);
  const previousTop = await rowTop();
  await origin.click();
  await expect(dialog).toBeVisible();
  await expect(dialog).toContainText("#600005");
  await expect(dialog.locator(".mc-table")).toHaveCount(2);
  await expect(dialog.locator(".hw-detail-player")).toHaveCount(10);
  await expect(dialog.locator(".hw-detail-player.me")).toContainText(
    "5 / 1 / 15",
  );
  await expect(close).toBeFocused();
  await page.keyboard.press("Control+k");
  await expect(page.getByRole("dialog")).toHaveCount(1);
  await page.screenshot({ path: "artifacts/screenshots/live-detail-1380.png" });
  await page.keyboard.press("Escape");
  await expect(dialog).toHaveCount(0);
  await expect(origin).toBeFocused();
  expect(await rowTop()).toBe(previousTop);
  expect((await calls()).filter((value) => value.startsWith("match:"))).toEqual(
    ["match:600005"],
  );
  report.checks.push(
    "滚动后点选第 6 场，打开对应十人数据，Esc 恢复列表焦点与滚动位置",
  );

  const peerRow = cards.nth(3).locator("button.live-match").first();
  await mockDetail({ failure: "unavailable" });
  await peerRow.focus();
  await page.keyboard.press("Enter");
  await expect(dialog.getByRole("alert")).toContainText("单局详情尚未生成");
  await dialog.getByRole("button", { name: "重新读取" }).click();
  await expect(dialog.locator(".hw-detail-player.me")).toContainText(
    "合成玩家名字较长3#1003",
  );
  await page.locator(".modal-backdrop").click({ position: { x: 12, y: 120 } });
  await expect(dialog).toHaveCount(0);
  for (const failure of ["mismatch", "private", "no-player"]) {
    await mockDetail({ failure });
    await peerRow.click();
    await expect(dialog.getByRole("alert")).toContainText("无法核对");
    await expect(dialog.locator(".hw-detail-player")).toHaveCount(0);
    await close.click();
  }
  report.checks.push(
    "键盘查看与失败重试有效，错误编号、隐私场次和缺少目标玩家时不展示无关详情",
  );

  await mockDetail({ delay: 750 });
  await peerRow.click();
  await expect(dialog.getByRole("status")).toBeVisible();
  await close.click();
  await cards.nth(8).locator("button.live-match").nth(2).click();
  await expect(dialog.locator(".hw-detail-player.me")).toContainText(
    "合成玩家名字较长8#1008",
  );
  await page.waitForTimeout(800);
  await expect(dialog).toContainText("#600802");
  await expect(dialog.locator(".hw-detail-player.me")).toContainText(
    "合成玩家名字较长8#1008",
  );
  await close.click();
  report.checks.push(
    "先关闭慢请求再点另一位玩家，迟到的结果不会覆盖新选中的场次",
  );

  await page.setViewportSize({ width: 1040, height: 700 });
  const narrow = await rowsOf(teams.nth(0));
  expect(narrow).toEqual([3, 2]);
  expect(await rowsOf(teams.nth(1))).toEqual([3, 2]);
  await expect(cards.first().locator(".live-hero-rate")).toHaveAttribute(
    "title",
    /本地测试数据.*海克斯大乱斗.*100 场/,
  );
  // 预组队角标是有意裁切的伪元素，会计入 scrollWidth，这里只量实际子元素。
  const clipped = await page.locator(".live-card").evaluateAll(
    (cards) =>
      cards.filter((card) => {
        const right = card.getBoundingClientRect().right;
        return [...card.children].some(
          (child) => child.getBoundingClientRect().right > right + 1,
        );
      }).length,
  );
  if (clipped) throw new Error(clipped + " 张卡片内容横向溢出");
  report.checks.push("1040×700：卡片自动换行，内容不横向溢出");
  await page.screenshot({ path: "artifacts/screenshots/live-full-1040.png" });
  const sharedRow = cards.nth(4).locator(".shared-match").first();
  await page.emulateMedia({ colorScheme: "dark" });
  await mockDetail({ failure: "no-owner" });
  await sharedRow.click();
  await expect(dialog.getByRole("alert")).toContainText("无法核对");
  await close.click();
  await sharedRow.click();
  await expect(dialog).toContainText("与你同局");
  await expect(dialog).toContainText("#800001");
  await expect(dialog.locator(".hw-detail-player.me")).toContainText(
    "7 / 1 / 17",
  );
  await expect(dialog.locator(".hw-detail-player")).toHaveCount(10);
  expect(
    await dialog
      .locator(".mc-table,.match-body,.mc-row")
      .evaluateAll((nodes) =>
        nodes.every((node) => node.scrollWidth <= node.clientWidth + 1),
      ),
  ).toBe(true);
  await page.screenshot({
    path: "artifacts/screenshots/live-detail-dark-1040.png",
  });
  const lastPlayer = dialog.locator(".hw-detail-player").last();
  await lastPlayer.scrollIntoViewIfNeeded();
  await expect(lastPlayer).toBeInViewport();
  await expect(close).toBeInViewport();
  await close.click();
  await page.emulateMedia({ colorScheme: "light" });
  expect(
    (await calls()).filter((x) => x === "history:fixture-full-4"),
  ).toHaveLength(1);
  report.checks.push(
    "同局详情要求双方均在场，深色窄窗可滚到最后一人，未重查受限玩家",
  );
  await page.getByRole("button", { name: "设置", exact: true }).click();
  await page.getByRole("button", { name: "玩家标记", exact: true }).click();
  await page.getByRole("button", { name: "清除", exact: true }).click();
  await page.getByRole("button", { name: "关闭设置" }).click();
  await expect(cards.nth(4).locator(".shared-match")).toHaveCount(0);
  await expect(cards.nth(4)).toContainText("无权查看战绩");
  report.checks.push("清除本机记录后当前实时卡片立即移除同局数据");
  await page.evaluate(() => window.rendererFixture.delayLookup(450));
  await page.getByRole("button", { name: "刷新实时对局" }).click();
  await expect
    .poll(
      async () =>
        (await calls()).filter((value) => value.startsWith("lookup:")).length,
    )
    .toBe(4);
  await mockDetail({ delay: 450 });
  await cards.first().locator("button.live-match").first().click();
  await expect(dialog.getByRole("status")).toBeVisible();
  await page.evaluate(() =>
    window.rendererFixture.state({ phase: "Lobby", platform: "NJ100" }),
  );
  await expect(cards).toHaveCount(0);
  await page.waitForTimeout(550);
  await expect(dialog).toHaveCount(0);
  await expect(cards).toHaveCount(0);
  expect(
    (await calls()).filter((value) => value === "history:fixture-full-3"),
  ).toHaveLength(1);
  report.checks.push("切区并离开本局后，延迟的资料响应不能触发旧玩家战绩请求");
  await page.evaluate(() => {
    window.rendererFixture.delayLookup(0);
    window.rendererFixture.state({ phase: "ChampSelect" });
  });
  await expect(cards).toHaveCount(5);
  await expect(page.locator(".live-bench-item")).toHaveCount(2);
  await expect(page.getByRole("button", { name: "发到聊天" })).toBeVisible();
  const bench = await page.locator(".live-bench").boundingBox();
  const last = await cards.last().boundingBox();
  expect(bench.y).toBeGreaterThanOrEqual(last.y + last.height - 1);
  report.checks.push("窄窗每队 3+2 排列，选人时备选席完整位于玩家卡片下方");
  await cards.nth(2).locator("button.live-match").first().click();
  await expect(dialog.locator(".hw-detail-player.me")).toContainText(
    "合成玩家名字较长2#1002",
  );
  await dialog.locator(".hw-detail-player.me").click();
  await expect(dialog).toHaveCount(0);
  const activeTab = page.locator(".player-tab.active");
  await expect(activeTab.locator(".hw-profile h2")).toHaveText(
    "合成玩家名字较长2",
  );
  await expect(activeTab.locator(".hw-match").first()).toBeVisible();
  report.checks.push("选人阶段可打开战绩，再点单局玩家进入该玩家的历史战绩");
} catch (error) {
  report.errors.push(error.message);
  process.exitCode = 1;
} finally {
  await application.close();
}
console.log(JSON.stringify(report));
if (report.errors.length) process.exitCode = 1;
