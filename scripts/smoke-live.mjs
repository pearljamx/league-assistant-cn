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
  await page.evaluate(() =>
    window.rendererFixture.state({ phase: "Lobby", platform: "NJ100" }),
  );
  await expect(cards).toHaveCount(0);
  await page.waitForTimeout(550);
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
} catch (error) {
  report.errors.push(error.message);
  process.exitCode = 1;
} finally {
  await application.close();
}
console.log(JSON.stringify(report));
if (report.errors.length) process.exitCode = 1;
