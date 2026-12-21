import {
  app,
  BrowserWindow,
  clipboard,
  ipcMain,
  nativeTheme,
  net,
  shell,
  globalShortcut,
  screen,
  session,
} from "electron";
import { join, dirname } from "node:path";
import { writeFile } from "node:fs/promises";
import { spawn } from "node:child_process";
import { fileURLToPath } from "node:url";
import { z } from "zod";
import { Storage } from "./storage";
import { Client } from "./client";
import { CatalogProvider } from "./providers/catalog";
import { TencentProvider } from "./providers/tencent";
import { AramHexProvider } from "./providers/aramhex";
import { HistoryProvider } from "./providers/history";
import { LiveGameProvider } from "./providers/live-game";
import { SkillRatingProvider, normalizeRatingRiotId } from "./providers/rating";
import { RuneService } from "./runes";
import { RecognitionService } from "./recognition";
import { FreeChest } from "./free-chest";
import { TencentStore } from "./providers/tencent-store";
import { StoreSession } from "./store-session";
import { AppError, safeError } from "./errors";
import {
  CompanionController,
  alignToClient,
  besideGame,
  companionBounds,
  companionLimits,
  companionSizes,
  type CompanionSizes,
  type CompanionRole,
  type WindowBounds,
} from "./companions";
import { clientWindowRect, resizeClientWindow } from "./client-window";
import { Toolkit } from "./toolkit";
import {
  recommendationFromAramgg,
  runePageFromStats,
} from "./providers/aramgg-recommend";
import { setPublicFetcher } from "./http";
import { createTray } from "./tray";
import { PlayerStore, playerTags } from "./players";
import { SecretStore } from "./secrets";
import { AramggProvider } from "./providers/aramgg";
import { AramggSources, PublicAramggProvider } from "./providers/aramgg-public";
import { AramBalanceProvider } from "./providers/aram-balance";
import { statsLine, summarize } from "./team-stats";
import {
  completeRiotId,
  publicPuuid,
  verifiedPuuid,
} from "../shared/public-identity";
import { Updater } from "./updater";
import {
  parseMatchReport,
  sameRiotId,
  watchHexdataReports,
} from "./providers/hexdata-capture";
import type { HexdataManualScore, Result, Settings } from "../shared/types";

const current = dirname(fileURLToPath(import.meta.url));
const root = join(current, "../..");
let mainWindow: BrowserWindow | null = null,
  overlay: BrowserWindow | null = null,
  pickerWindow: BrowserWindow | null = null,
  infoWindow: BrowserWindow | null = null,
  hexdataWindow: BrowserWindow | null = null;
let quitting = false;
let tray: ReturnType<typeof createTray> | null = null;
const showMain = () => {
  if (!mainWindow || mainWindow.isDestroyed()) return;
  if (mainWindow.isMinimized()) mainWindow.restore();
  mainWindow.show();
  mainWindow.focus();
};
/** Hexdata 官方页面只允许在其自有域名内导航；其他链接交给系统浏览器。 */
const hexdataPage = (raw: string) => {
  try {
    const url = new URL(raw);
    return (
      url.protocol === "https:" &&
      (url.hostname === "hexdata.com.cn" ||
        url.hostname.endsWith(".hexdata.com.cn"))
    );
  } catch {
    return false;
  }
};
const openOutside = (raw: string) => {
  if (/^https:\/\//.test(raw)) void shell.openExternal(raw);
};
/** 官方查分窗口里，用户自己查询得到的结果交给这里记录（启动后设置）。 */
let onHexdataReport: ((body: unknown) => void) | null = null;
// 该窗口不在 ownedWindows 中、没有 preload，因此无法调用助手的任何接口。
function openHexdata(url: string) {
  if (hexdataWindow && !hexdataWindow.isDestroyed()) {
    if (hexdataWindow.isMinimized()) hexdataWindow.restore();
    hexdataWindow.show();
    hexdataWindow.focus();
    return;
  }
  const partition = "persist:hexdata";
  session
    .fromPartition(partition)
    .setPermissionRequestHandler((_contents, _permission, done) => done(false));
  hexdataWindow = new BrowserWindow({
    width: 1100,
    height: 780,
    minWidth: 720,
    minHeight: 520,
    title: "Hexdata 海斗查分（官方页面，需登录 Hexdata 账号）",
    icon: join(root, "resources/icon.png"),
    autoHideMenuBar: true,
    backgroundColor: "#0d1215",
    webPreferences: {
      partition,
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      webSecurity: true,
    },
  });
  const contents = hexdataWindow.webContents;
  watchHexdataReports(contents, (body) => onHexdataReport?.(body));
  contents.setWindowOpenHandler(({ url: next }) => {
    if (hexdataPage(next)) void contents.loadURL(next);
    else openOutside(next);
    return { action: "deny" };
  });
  const guard = (event: { preventDefault(): void }, next: string) => {
    if (hexdataPage(next)) return;
    event.preventDefault();
    openOutside(next);
  };
  contents.on("will-navigate", guard);
  contents.on("will-redirect", guard);
  hexdataWindow.on("page-title-updated", (event) => event.preventDefault());
  hexdataWindow.on("closed", () => {
    hexdataWindow = null;
  });
  void hexdataWindow.loadURL(url).catch(() => {});
}
const ownedWindows = () =>
  [mainWindow, overlay, pickerWindow, infoWindow].filter(
    (window): window is BrowserWindow =>
      Boolean(window && !window.isDestroyed()),
  );
let client: Client, recognition: RecognitionService;
let freeChest: FreeChest | undefined;
// 改名为 PEARLJAM HEX 后仍沿用原用户目录，保留设置、玩家标记与缓存；
// 显式传入 --user-data-dir（隔离测试）时以其为准。
if (!app.commandLine.hasSwitch("user-data-dir"))
  app.setPath("userData", join(app.getPath("appData"), "英雄联盟助手"));
const single = app.requestSingleInstanceLock();
if (!single) app.quit();
else {
  app.on("second-instance", showMain);
  void app
    .whenReady()
    .then(async () => {
      app.setAppUserModelId("cn.leagueassistant.desktop");
      setPublicFetcher(net.fetch.bind(net) as typeof fetch);
      const storage = new Storage(join(app.getPath("userData"), "local"));
      await storage.initialize();
      // 只给助手窗口配色，独立的外部网页继续跟随系统。
      function windowPalette() {
        const appearance = storage.getSettings().appearance ?? "system";
        const dark =
          appearance === "system"
            ? nativeTheme.shouldUseDarkColors
            : appearance === "dark";
        return {
          color: dark ? "#17181e" : "#f6f7fb",
          symbolColor: dark ? "#e1e4ee" : "#30333e",
          height: 44,
        };
      }
      function syncWindowPalette() {
        const palette = windowPalette();
        mainWindow?.setTitleBarOverlay(palette);
        for (const window of [mainWindow, pickerWindow, infoWindow])
          if (window && !window.isDestroyed())
            window.setBackgroundColor(palette.color);
      }
      client = new Client(storage);
      const companions = new CompanionController();
      const readyCompanions = new Set<CompanionRole>();
      const userMoved = new Set<CompanionRole>();
      let lastClientRect: WindowBounds | null = null;
      // 开发版记录小窗显示决策（仅阶段与可见性，无账号信息），便于排查“窗口未出现”。
      const trace: string[] = [];
      const traceFile = join(
        app.getPath("userData"),
        "local",
        "companion-trace.log",
      );
      const note = (line: string) => {
        if (app.isPackaged) return;
        trace.push(`${new Date().toISOString()} ${line}`);
        if (trace.length > 120) trace.splice(0, trace.length - 120);
        void writeFile(traceFile, trace.join("\n") + "\n", "utf8").catch(
          () => {},
        );
      };
      let companionSelectionRequest = 0;
      const catalog = new CatalogProvider(storage),
        tencent = new TencentProvider(storage, catalog),
        aramhex = new AramHexProvider(storage);
      const history = new HistoryProvider(client, storage),
        liveGame = new LiveGameProvider(client),
        rating = new SkillRatingProvider(),
        runes = new RuneService(client, storage, tencent),
        players = new PlayerStore(storage),
        toolkit = new Toolkit(client),
        aramgg = new AramggSources(
          new PublicAramggProvider(storage),
          new AramggProvider(
            storage,
            new SecretStore(join(app.getPath("userData"), "local")),
          ),
        );
      const balance = new AramBalanceProvider(storage);
      // 在线更新：只有安装版能下载后静默安装；便携版（PORTABLE_EXECUTABLE_FILE）与开发版只提示。
      const localDir = join(app.getPath("userData"), "local");
      const updater = new Updater(app.getVersion(), {
        fetch: net.fetch.bind(net) as typeof fetch,
        directory: localDir,
        installable: app.isPackaged && !process.env.PORTABLE_EXECUTABLE_FILE,
        emit: (value) => {
          for (const window of ownedWindows())
            window.webContents.send("assistant:update", value);
        },
        launch: (file) => {
          // electron-builder 安装包：--updated 静默覆盖原安装目录，--force-run 装完重新启动。
          spawn(file, ["--updated", "/S", "--force-run"], {
            detached: true,
            stdio: "ignore",
          }).unref();
          quitting = true;
          setTimeout(() => app.quit(), 300);
        },
      });
      // 删除旧版本安装包，保留新版本未下完的部分以便续传。
      void updater.cleanup();
      const autoCheck = () => {
        if (storage.getSettings().autoCheckUpdate !== false)
          void updater.check();
      };
      setTimeout(autoCheck, 20_000).unref();
      setInterval(autoCheck, 6 * 60 * 60_000).unref();
      // 公共数据：启动时与每 30 分钟检查一次清单。
      void aramgg.refresh();
      setInterval(() => void aramgg.refresh(), 30 * 60 * 1000).unref();
      recognition = new RecognitionService(
        client,
        storage,
        aramhex,
        root,
        process.resourcesPath,
        app.isPackaged,
      );
      const currentState = () => ({
        ...client.state,
        freeChest: freeChest?.state,
      });
      const store = new TencentStore(
        new StoreSession(join(root, "resources/icon.png")),
      );
      freeChest = new FreeChest(client, storage, store, () =>
        broadcast("assistant:state", currentState()),
      );
      const query = z.object({
        mode: z.enum(["rift", "aram", "hex"]),
        band: z.enum(["all", "casual", "mid", "high"]),
        tier: z.number().int().min(1).max(255),
        position: z.enum([
          "ALL",
          "TOP",
          "JUNGLE",
          "MIDDLE",
          "BOTTOM",
          "SUPPORT",
        ]),
      });
      const hero = z.number().int().min(1).max(100000),
        band = z.enum(["all", "casual", "mid", "high"]);
      const id = z.string().regex(/^[\w-]{1,128}$/),
        matchId = z.string().regex(/^\d{1,20}$/);
      const settingsPatch = z
        .object({
          appearance: z.enum(["system", "light", "dark"]).optional(),
          autoAccept: z.boolean().optional(),
          acceptDelayMs: z.number().int().min(1000).max(10000).optional(),
          autoMatch: z.boolean().optional(),
          autoMatchDelayMs: z.number().int().min(1000).max(30000).optional(),
          autoMatchMinMembers: z.number().int().min(1).max(5).optional(),
          autoMatchWaitInvites: z.boolean().optional(),
          autoPlayAgain: z.boolean().optional(),
          autoSkipHonor: z.boolean().optional(),
          autoCheckUpdate: z.boolean().optional(),
          band: band.optional(),
          mode: z.enum(["rift", "aram", "hex"]).optional(),
          position: z
            .enum(["ALL", "TOP", "JUNGLE", "MIDDLE", "BOTTOM", "SUPPORT"])
            .optional(),
          tier: z.number().int().optional(),
          autoRecognize: z.boolean().optional(),
          monitor: z.number().int().min(0).max(15).optional(),
          overlay: z.boolean().optional(),
          surrenderOverlay: z.boolean().optional(),
          companionWindows: z.boolean().optional(),
          closeAction: z.enum(["ask", "tray", "quit"]).optional(),
          // 界面只能清除保存的位置（恢复自动贴靠），位置本身由拖动窗口写入。
          companionPosition: z.null().optional(),
          hexSource: z.enum(["aramgg", "aramhex"]).optional(),
          autoSelect: z
            .object({
              pick: z.boolean().optional(),
              pickChampions: z.array(hero).max(10).optional(),
              ban: z.boolean().optional(),
              banChampions: z.array(hero).max(10).optional(),
              lock: z.boolean().optional(),
              lockDelayMs: z.number().int().min(1000).max(20000).optional(),
              bench: z.boolean().optional(),
              benchChampions: z.array(hero).max(10).optional(),
            })
            .strict()
            .optional(),
        })
        .strict();
      function handle(
        name: string,
        handler: (...args: any[]) => unknown,
        withSender = false,
      ) {
        ipcMain.handle(
          "assistant:" + name,
          async (event, ...args): Promise<Result<any>> => {
            if (
              !ownedWindows().some(
                (window) => window.webContents.id === event.sender.id,
              )
            )
              return {
                ok: false,
                code: "INVALID_SENDER",
                error: "未知界面请求已拒绝。",
              };
            try {
              return {
                ok: true,
                data: await handler(
                  ...(withSender ? [args[0], event.sender.id] : args),
                ),
              };
            } catch (error) {
              const safe = safeError(error);
              return {
                ok: false,
                code: error instanceof z.ZodError ? "INVALID_INPUT" : safe.code,
                error:
                  error instanceof z.ZodError
                    ? "输入格式不正确，请检查后重试。"
                    : safe.message,
              };
            }
          },
        );
      }
      handle("state", currentState);
      handle(
        "free-chest",
        (input, sender) => {
          const { command, view } = z
            .object({ command: z.unknown(), view: z.number().int().positive() })
            .strict()
            .parse(input);
          if (
            !mainWindow ||
            mainWindow.isDestroyed() ||
            sender !== mainWindow.webContents.id ||
            freeChest?.state?.view !== view
          )
            throw new AppError(
              "宝箱状态有变化，请核对当前账号和大区。",
              "STALE_CHEST",
            );
          return freeChest.command(command);
        },
        true,
      );
      handle("settings", () => storage.getSettings());
      handle("settings-save", async (patch) => {
        const parsed = settingsPatch.parse(patch);
        // autoSelect 可只传部分字段，由 validateSettings 与现有值合并。
        const settings = await storage.updateSettings(
          parsed as Partial<Settings>,
        );
        if (parsed.appearance !== undefined) {
          syncWindowPalette();
          if (Object.keys(parsed).length === 1) {
            // 切换外观不能重置 OCR，也不应触发选人、匹配或弹窗重新贴靠。
            broadcast("assistant:settings", settings);
            return settings;
          }
        }
        client.updateAutomation();
        if (parsed.companionPosition === null) repositionCompanions();
        // 只改显示来源或关闭方式时保留当前三选一识别结果。
        if (
          !Object.keys(parsed).every((key) =>
            [
              "hexSource",
              "closeAction",
              "companionPosition",
              "appearance",
            ].includes(key),
          )
        )
          recognition.settingsChanged();
        broadcast("assistant:settings", settings);
        tray?.update(settings);
        updateOverlay();
        updateCompanionWindows();
        return settings;
      });
      handle("catalog", () => catalog.get());
      handle("selection", () => client.selection);
      handle("live-game", () => liveGame.get());
      handle("champion-choices", () => client.getChampionChoices());
      handle("champion-choose", (value) =>
        client.chooseChampion(hero.parse(value)),
      );
      handle("matchmaking", (value) =>
        client.matchmaking(z.enum(["start", "cancel", "skip"]).parse(value)),
      );
      handle("berserk", (value) => client.setBerserk(z.boolean().parse(value)));
      /**
       * 近期同模式战绩：选人阶段汇总队友（可发到只有队友可见的选人聊天）；
       * 对局中汇总双方，只能复制（发到游戏内聊天需要模拟键盘，不做）。
       */
      handle("team-stats", async (value) => {
        const action = z.enum(["send", "copy"]).parse(value);
        const state = client.state;
        const owner = state.summoner?.puuid;
        if (state.status !== "connected" || !owner)
          throw new AppError("请先启动并登录国服客户端。", "CLIENT_OFFLINE");
        const mode = state.mode,
          phase = state.phase,
          platform = state.platform,
          generation = client.sessionGeneration;
        const names = new Map(
          ((await catalog.get().catch(() => null))?.champions ?? []).map(
            (champion) => [champion.id, champion.name],
          ),
        );
        const isCurrent = () =>
          client.state.status === "connected" &&
          client.state.summoner?.puuid === owner &&
          client.state.platform === platform &&
          client.state.phase === phase &&
          client.state.mode === mode &&
          client.sessionGeneration === generation;
        let targets: {
          puuid: string | null;
          label: string;
          riotId?: string | null;
        }[];
        if (phase === "ChampSelect") {
          targets = client.selection.members
            .filter((member) => member.puuid !== owner)
            .map((member, index) => ({
              puuid: publicPuuid(member.puuid),
              label:
                [names.get(member.championId), member.name]
                  .filter(Boolean)
                  .join(" ") || `队友${index + 1}`,
            }));
        } else if (["GameStart", "InProgress", "Reconnect"].includes(phase)) {
          if (action === "send")
            throw new AppError(
              "对局中无法发到游戏内聊天，请使用复制后自行粘贴。",
              "CHAT_IN_GAME",
            );
          const live = await liveGame.get();
          const team = live.players.find((player) => player.isSelf)?.teamId;
          targets = live.players
            .filter((player) => !player.isSelf)
            .sort(
              (a, b) => Number(b.teamId === team) - Number(a.teamId === team),
            )
            .map((player) => ({
              puuid: player.identityHidden ? null : player.puuid,
              riotId: player.identityHidden
                ? null
                : completeRiotId(player.riotId),
              label: [
                player.teamId === team ? "友" : "敌",
                names.get(player.championId),
                player.riotId,
              ]
                .filter(Boolean)
                .join(" "),
            }));
        } else
          throw new AppError(
            "请在选人阶段或对局中使用。",
            "STATS_INVALID_PHASE",
          );
        if (!targets.length)
          throw new AppError("没有可汇总的玩家。", "STATS_EMPTY");
        const lines = await Promise.all(
          targets.slice(0, 9).map(async (target) => {
            if (!target.puuid && !target.riotId)
              return `${target.label.slice(0, 40)}：身份隐藏`;
            try {
              if (!isCurrent()) return statsLine(target.label, null, mode);
              let puuid = target.puuid;
              if (!puuid && target.riotId)
                puuid = verifiedPuuid(
                  target.riotId,
                  await client.findSummoner(target.riotId),
                );
              if (!puuid || !isCurrent())
                return statsLine(target.label, null, mode);
              const page = await history.history(puuid, 0);
              return statsLine(
                target.label,
                summarize(page.matches, puuid, mode),
                mode,
              );
            } catch {
              return statsLine(target.label, null, mode);
            }
          }),
        );
        if (!isCurrent())
          throw new AppError("账号或对局阶段已变化，请重试。", "STALE_ACCOUNT");
        if (action === "copy") clipboard.writeText(lines.join("\n"));
        else await client.sendChampSelectChat(lines);
        return { lines };
      });
      handle("aram-balance", () => balance.get());
      handle("update-state", () => updater.state);
      handle("update-action", async (value) => {
        const action = z
          .enum(["check", "download", "install", "page"])
          .parse(value);
        if (action === "check") return updater.check();
        if (action === "download") return updater.download();
        if (action === "install") return updater.install();
        await shell.openExternal(
          updater.state.pageUrl ??
            "https://github.com/pearljamx/league-assistant-cn/releases",
        );
        return updater.state;
      });
      handle("companion-state", () => companions.snapshot());
      handle("companion-select", async (value) => {
        const request = ++companionSelectionRequest;
        const context = () =>
          `${client.sessionGeneration}:${client.state.status}:${client.state.summoner?.puuid}:${client.state.platform}:${client.state.phase}:${client.state.championId}`;
        const originalContext = context();
        const championId = value === null ? null : hero.parse(value);
        if (
          championId !== null &&
          !(await catalog.get()).champions.some(
            (champion) => champion.id === championId,
          )
        )
          throw new AppError(
            "当前资料未收录该英雄，请刷新后重试。",
            "INVALID_CHAMPION",
          );
        if (
          request !== companionSelectionRequest ||
          context() !== originalContext
        )
          throw new AppError(
            "英雄或账号状态已变化，请重新选择。",
            "STALE_SELECTION",
          );
        const state = companions.select(championId);
        broadcast("assistant:companion", state);
        return state;
      });
      handle(
        "companion-window",
        async (value, senderId) => {
          const action = z.enum(["hide", "show", "main"]).parse(value);
          if (action === "main") {
            showMain();
            return;
          }
          if (action === "show") {
            if (storage.getSettings().companionWindows === false) {
              const settings = await storage.updateSettings({
                companionWindows: true,
              });
              broadcast("assistant:settings", settings);
              tray?.update(settings);
            }
            companions.reopen();
          } else {
            if (pickerWindow?.webContents.id === senderId)
              companions.dismiss("picker");
            else if (infoWindow?.webContents.id === senderId)
              companions.dismiss("info");
            else throw new AppError("只能收起当前弹窗。", "INVALID_WINDOW");
          }
          updateCompanionWindows();
        },
        true,
      );
      handle("overview", (value) => {
        const parsed = query.parse(value);
        return parsed.mode === "hex"
          ? aramhex.overview(parsed.band)
          : tencent.overview(parsed);
      });
      handle("recommendation", async (championId, value) => {
        const id = hero.parse(championId),
          stats = query.parse(value);
        // 极地大乱斗：腾讯 101 没有出装统计，默认用 aramgg（队列 450 全球统计，公共数据包免 Key）。
        if (stats.mode === "aram") {
          await catalog.get().catch(() => null);
          const fromAramgg = await aramgg
            .champion(id)
            .then((data) => recommendationFromAramgg(data, catalog.styles))
            .catch(() => null);
          if (fromAramgg) return fromAramgg;
        }
        const result = await tencent.recommendation(id, stats);
        // 海克斯模式腾讯没有符文时，补上 aramgg 的极地大乱斗符文并在方案名里标明来源。
        if (stats.mode === "hex" && !result.runes.length) {
          await catalog.get().catch(() => null);
          const page = await aramgg
            .champion(id)
            .then((data) => runePageFromStats(data.runeStats, catalog.styles))
            .catch(() => null);
          if (page)
            return {
              ...result,
              runes: [{ ...page, label: "aramgg 极地大乱斗 · 单项最常选组合" }],
            };
        }
        return result;
      });
      handle("augments", (championId, value) =>
        aramhex.augments(
          championId === null ? null : hero.parse(championId),
          band.parse(value),
        ),
      );
      handle("history", async (puuid, start) => {
        const target = id.parse(puuid);
        const owner = client.state.summoner?.puuid,
          platform = client.state.platform;
        const page = await history.history(
          target,
          z.number().int().min(0).max(10000).parse(start),
        );
        // 只用本人战绩记录“遇到过的玩家”，且账号与大区在请求期间未变化。
        if (
          owner &&
          target === owner &&
          client.state.summoner?.puuid === owner &&
          client.state.platform === platform
        )
          void players.record(owner, platform, page.matches).catch(() => {});
        return page;
      });
      const currentOwner = () => {
        const owner = client.state.summoner?.puuid;
        if (!owner || client.state.status !== "connected")
          throw new AppError("请先连接并登录客户端。", "CLIENT_OFFLINE");
        return { owner, platform: client.state.platform };
      };
      const noteInput = z
        .object({
          puuid: id,
          name: z.string().max(64),
          tag: z.enum(playerTags as [string, ...string[]]).nullable(),
          note: z.string().max(200),
        })
        .strict();
      handle("player-note", (value) => players.note(id.parse(value)));
      handle("player-note-save", (value) => {
        const input = noteInput.parse(value);
        return players.saveNote({
          ...input,
          tag: input.tag as (typeof playerTags)[number] | null,
          platform: client.state.platform,
        });
      });
      handle("player-notes", () => players.listNotes());
      handle("player-note-delete", (value) =>
        players.deleteNote(id.parse(value)),
      );
      handle("encounters", async (value) => {
        const { owner, platform } = currentOwner();
        const result = await players.encounters(
          owner,
          platform,
          id.parse(value),
        );
        const current = currentOwner();
        if (current.owner !== owner || current.platform !== platform)
          throw new AppError(
            "账号或大区已变化，请重新读取同局记录。",
            "ACCOUNT_CHANGED",
          );
        return result;
      });
      // API Key 只进不出：界面只能写入或清除，状态里只返回末 4 位。
      handle("aramgg-status", () => aramgg.status());
      handle("aramgg-key-save", (value) =>
        aramgg.setKey(
          value === null
            ? null
            : z
                .string()
                .trim()
                .regex(/^[\w-]{16,200}$/, "API Key 格式不正确")
                .parse(value),
        ),
      );
      handle("aramgg-champion", (value) => aramgg.champion(hero.parse(value)));
      handle("aramgg-augments", () => aramgg.augments());
      handle("encounters-clear", () => {
        const { owner, platform } = currentOwner();
        return players.clearEncounters(owner, platform);
      });
      handle("match", (value) => history.match(matchId.parse(value)));
      // 工具集：全部由用户点击触发。
      handle("toolkit-reroll-state", () => toolkit.rerollState());
      handle("toolkit-reroll", () => toolkit.reroll());
      handle("toolkit-restart-ux", () => toolkit.restartUx());
      handle("toolkit-fix-window", async () => {
        const size = await toolkit.expectedWindowSize();
        if (!(await resizeClientWindow(size.width, size.height)))
          throw new AppError(
            "没有找到可调整的客户端窗口（最小化时请先还原）。",
            "CLIENT_WINDOW_MISSING",
          );
        return { width: size.width, height: size.height };
      });
      handle("toolkit-friends", () => toolkit.friends());
      handle("toolkit-spectate", (value) => toolkit.spectate(id.parse(value)));
      handle("toolkit-chat", () => toolkit.chat());
      handle("toolkit-chat-save", (value) =>
        toolkit.setChat(
          z
            .object({
              availability: z
                .enum(["chat", "away", "mobile", "offline"])
                .optional(),
              statusMessage: z.string().max(200).optional(),
            })
            .strict()
            .parse(value),
        ),
      );
      handle("summoner", (value) =>
        client.findSummoner(z.string().min(1).max(100).parse(value)),
      );
      handle("ranked", (value) => client.getRanked(id.parse(value)));
      handle("runes", (championId, value, index, expectedPerks) =>
        runes.apply(
          hero.parse(championId),
          query.parse(value),
          z.number().int().min(0).max(100).parse(index),
          z.array(z.number().int().positive()).length(9).parse(expectedPerks),
        ),
      );
      handle("rating", async (value) => {
        const owner = client.state.summoner?.puuid;
        const platform = client.state.platform;
        const generation = client.sessionGeneration;
        const status = client.state.status;
        const riotId =
          value === undefined
            ? client.state.summoner?.tagLine
              ? `${client.state.summoner.gameName}#${client.state.summoner.tagLine}`
              : undefined
            : z.string().min(1).max(100).parse(value);
        const result = await rating.query(riotId, platform);
        // 查询本人时附上本机记录；查询其他玩家时附上在官方窗口查过的结果。
        const manual =
          value === undefined && owner
            ? await manualScore(platform, owner)
            : riotId
              ? await capturedScore(riotId)
              : null;
        if (
          client.state.summoner?.puuid !== owner ||
          client.state.platform !== platform ||
          client.sessionGeneration !== generation ||
          client.state.status !== status
        )
          throw new AppError("账号或大区已变化，请重新查询。", "STALE_ACCOUNT");
        return { ...result, manual };
      });
      /**
       * Hexdata 接口明确拒绝脚本调用（403 web_lookup_only），因此不自动查询；
       * 用户在官网查到后可手动记录本人的分数，只存本机并标注为手动记录。
       */
      const manualKey = (platform: string | null, puuid: string) =>
        `hexdata-manual-v1:${platform ?? ""}:${puuid}`;
      async function manualScore(
        platform: string | null,
        puuid: string,
      ): Promise<HexdataManualScore | null> {
        const saved = await storage.cache<HexdataManualScore | null>(
          manualKey(platform, puuid),
        );
        const data = saved?.data;
        return data &&
          Number.isInteger(data.score) &&
          typeof data.recordedAt === "string"
          ? data
          : null;
      }
      const captureKey = (riotId: string) =>
        `hexdata-capture-v1:${riotId.toLowerCase()}`;
      async function capturedScore(riotId: string) {
        const saved = await storage.cache<HexdataManualScore | null>(
          captureKey(normalizeRatingRiotId(riotId)),
        );
        const data = saved?.data;
        return data && Number.isInteger(data.score) ? data : null;
      }
      /**
       * 用户在官方窗口查询后记录结果：按游戏 ID 保存；查的是本人时同时作为本人的海斗分，
       * 并通知小窗刷新。数据不足或格式不符的结果不记录。
       */
      onHexdataReport = (body) =>
        void (async () => {
          const capture = parseMatchReport(body);
          if (!capture) return;
          await storage.put(captureKey(capture.riotId), capture.score);
          const own = client.state.summoner;
          if (
            own?.puuid &&
            own.tagLine &&
            client.state.status === "connected" &&
            sameRiotId(capture.riotId, `${own.gameName}#${own.tagLine}`)
          )
            await storage.put(
              manualKey(client.state.platform, own.puuid),
              capture.score,
            );
          broadcast("assistant:hexdata-score", {
            riotId: capture.riotId,
            score: capture.score,
          });
        })().catch(() => {});
      handle("hexdata-score-save", async (value) => {
        const score = z
          .number()
          .int()
          .min(0)
          .max(10000)
          .nullable()
          .parse(value);
        const owner = client.state.summoner?.puuid;
        if (!owner || client.state.status !== "connected")
          throw new AppError(
            "请先登录客户端再记录本人海斗分。",
            "CLIENT_OFFLINE",
          );
        const record =
          score === null
            ? null
            : {
                score,
                recordedAt: new Date().toISOString(),
                source: "manual" as const,
              };
        await storage.put(manualKey(client.state.platform, owner), record);
        return record;
      });
      const urls = {
        hexdata: "https://hexdata.com.cn/matchmaking-position",
        github: "https://github.com/pearljamx/league-assistant-cn",
        "data-license": "https://github.com/czgreat/aramhex-data",
        "aramgg-developer": "https://data.dtodo.cn/developer.html",
      };
      handle("open", (value, riotId) => {
        const target = z
          .enum([
            "hexdata",
            "hexdata-copy",
            "github",
            "data-license",
            "aramgg-developer",
          ])
          .parse(value);
        if (target === "hexdata-copy") {
          // 复制本人 Riot ID 方便在官方页面粘贴查询；不向页面注入或代填。
          // 可传入其他玩家的完整游戏 ID；否则复制本人。
          const own = client.state.summoner;
          const target =
            riotId === undefined
              ? own?.gameName && own.tagLine
                ? `${own.gameName}#${own.tagLine}`
                : null
              : normalizeRatingRiotId(z.string().max(100).parse(riotId));
          if (target && /^[^#\r\n]+#[^#\r\n]+$/.test(target))
            clipboard.writeText(target);
          openHexdata(urls.hexdata);
        } else if (target === "hexdata") openHexdata(urls.hexdata);
        else return shell.openExternal(urls[target]);
      });
      handle("recognition", () => recognition.state);
      handle("scan", () => recognition.scan());
      handle("manual", (value) =>
        recognition.manual(z.array(hero).length(3).parse(value)),
      );
      handle("displays", () => recognition.displays());
      handle("main-window", (value) => {
        const action = z.enum(["tray", "quit"]).parse(value);
        if (action === "quit") {
          quitting = true;
          app.quit();
        } else mainWindow?.hide();
      });
      const preload = join(current, "../preload/index.cjs");
      const webPreferences = {
        preload,
        contextIsolation: true,
        nodeIntegration: false,
        sandbox: true,
        webSecurity: true,
      };
      mainWindow = new BrowserWindow({
        width: 1380,
        height: 900,
        minWidth: 1040,
        minHeight: 700,
        backgroundColor: windowPalette().color,
        title: "PEARLJAM HEX",
        icon: join(root, "resources/icon.png"),
        autoHideMenuBar: true,
        // 自定义标题栏：保留 Windows 原生最小化/最大化/关闭按钮与贴靠布局。
        titleBarStyle: "hidden",
        titleBarOverlay: windowPalette(),
        show: false,
        webPreferences,
      });
      nativeTheme.on("updated", syncWindowPalette);
      mainWindow.once("closed", () =>
        nativeTheme.off("updated", syncWindowPalette),
      );
      mainWindow.on("ready-to-show", () => mainWindow?.show());
      mainWindow.on("close", (event) => {
        if (quitting) return;
        const action = storage.getSettings().closeAction ?? "ask";
        if (action === "quit") return;
        event.preventDefault();
        if (action === "tray") mainWindow?.hide();
        else {
          showMain();
          mainWindow?.webContents.send("assistant:close-request");
        }
      });
      // Windows 注销/关机时直接退出，不弹关闭询问。
      mainWindow.on("session-end", () => {
        quitting = true;
      });
      mainWindow.on("closed", () => {
        mainWindow = null;
        app.quit();
      });
      overlay = new BrowserWindow({
        width: 340,
        height: 365,
        frame: false,
        transparent: true,
        resizable: false,
        movable: false,
        focusable: false,
        show: false,
        skipTaskbar: true,
        alwaysOnTop: true,
        webPreferences: { ...webPreferences, backgroundThrottling: false },
      });
      overlay.setIgnoreMouseEvents(true, { forward: true });
      overlay.setAlwaysOnTop(true, "screen-saver");
      const area = screen.getDisplayMatching(mainWindow.getBounds()).workArea;
      const saved = storage.getSettings().companionSize ?? {};
      const bounds = companionBounds(area, {
        picker: saved.picker ?? companionSizes.picker,
        info: saved.info ?? companionSizes.info,
      });
      for (const role of ["picker", "info"] as const) {
        const window = new BrowserWindow({
          ...bounds[role],
          frame: false,
          // 无边框窗口仍可从边缘拖动调整大小；尺寸会记住到下次启动。
          resizable: true,
          ...companionLimits[role],
          maxWidth: companionLimits.maxWidth,
          maxHeight: companionLimits.maxHeight,
          maximizable: false,
          fullscreenable: false,
          movable: true,
          show: false,
          skipTaskbar: true,
          alwaysOnTop: true,
          backgroundColor: windowPalette().color,
          title:
            role === "picker"
              ? "Mini · PEARLJAM HEX"
              : "英雄推荐 · PEARLJAM HEX",
          webPreferences,
        });
        if (role === "picker") pickerWindow = window;
        else infoWindow = window;
        // 用户拖动过的小窗保持其位置，并记住到下次显示和下次启动。
        window.on("will-move", () => userMoved.add(role));
        window.on("moved", () => {
          if (window.isDestroyed() || !userMoved.has(role)) return;
          const { x, y } = window.getBounds();
          const current = storage.getSettings().companionPosition ?? {};
          void storage
            .updateSettings({
              companionPosition: { ...current, [role]: { x, y } },
            })
            .catch(() => {});
        });
        window.on("resized", () => {
          if (window.isDestroyed()) return;
          const { width, height } = window.getBounds();
          const current = storage.getSettings().companionSize ?? {};
          void storage
            .updateSettings({
              companionSize: { ...current, [role]: { width, height } },
            })
            .catch(() => {});
        });
        // ready-to-show 之外以页面加载完成作为备用就绪信号。
        const markReady = (source: string) => {
          if (readyCompanions.has(role)) return;
          readyCompanions.add(role);
          note(`${role} ready via ${source}`);
          updateCompanionWindows();
        };
        window.on("ready-to-show", () => markReady("ready-to-show"));
        window.webContents.on("did-finish-load", () =>
          setTimeout(() => markReady("did-finish-load"), 300),
        );
        window.on("close", (event) => {
          if (quitting) return;
          event.preventDefault();
          companions.dismiss(role);
          window.hide();
        });
      }
      for (const window of ownedWindows()) {
        window.webContents.setWindowOpenHandler(() => ({ action: "deny" }));
        window.webContents.on("will-navigate", (event) =>
          event.preventDefault(),
        );
      }
      if (process.env.ELECTRON_RENDERER_URL) {
        await mainWindow.loadURL(process.env.ELECTRON_RENDERER_URL);
        await overlay.loadURL(process.env.ELECTRON_RENDERER_URL + "/#overlay");
        await pickerWindow!.loadURL(
          process.env.ELECTRON_RENDERER_URL + "/#champion-picker",
        );
        await infoWindow!.loadURL(
          process.env.ELECTRON_RENDERER_URL + "/#champion-info",
        );
      } else {
        await mainWindow.loadFile(join(current, "../renderer/index.html"));
        await overlay.loadFile(join(current, "../renderer/index.html"), {
          hash: "overlay",
        });
        await pickerWindow!.loadFile(join(current, "../renderer/index.html"), {
          hash: "champion-picker",
        });
        await infoWindow!.loadFile(join(current, "../renderer/index.html"), {
          hash: "champion-info",
        });
      }
      const toggleSetting = async (key: "autoAccept" | "companionWindows") => {
        const current = storage.getSettings();
        const settings = await storage.updateSettings({
          [key]:
            key === "companionWindows"
              ? current.companionWindows === false
              : !current.autoAccept,
        });
        client.updateAutomation();
        broadcast("assistant:settings", settings);
        tray?.update(settings);
        updateCompanionWindows();
      };
      tray = createTray(
        join(root, "resources/tray.png"),
        storage.getSettings(),
        {
          show: showMain,
          toggleAutoAccept: () =>
            void toggleSetting("autoAccept").catch(() => {}),
          toggleCompanions: () =>
            void toggleSetting("companionWindows").catch(() => {}),
          quit: () => {
            quitting = true;
            app.quit();
          },
        },
      );
      function broadcast(event: string, data: unknown) {
        for (const window of ownedWindows())
          window.webContents.send(event, data);
      }
      // 函数声明会提升：小窗 ready-to-show 可能早于这里执行。
      function companionWindow(role: CompanionRole) {
        return role === "picker" ? pickerWindow : infoWindow;
      }
      /** 两个小窗的尺寸取自用户保存的尺寸或默认值，不用测量值，避免缩放取整导致越调越大。 */
      const companionSizesNow = (): CompanionSizes => {
        const saved = storage.getSettings().companionSize ?? {};
        return {
          picker: saved.picker ?? companionSizes.picker,
          info: saved.info ?? companionSizes.info,
        };
      };
      /** 贴在客户端窗口旁边；不知道客户端位置时放在主窗口所在屏幕右上角。 */
      function layoutCompanions(rect: WindowBounds | null) {
        const sizes = companionSizesNow();
        if (rect) {
          const dip = screen.screenToDipRect(null, rect);
          return alignToClient(
            dip,
            screen.getDisplayMatching(dip).workArea,
            sizes,
          );
        }
        const anchor =
          mainWindow && !mainWindow.isDestroyed()
            ? mainWindow.getBounds()
            : screen.getPrimaryDisplay().workArea;
        return companionBounds(
          screen.getDisplayMatching(anchor).workArea,
          sizes,
        );
      }
      /** 上次关闭时的位置：窗口左上角仍落在某个屏幕的工作区内才使用，屏幕变化后退回贴靠。 */
      function savedPosition(role: CompanionRole) {
        const saved = storage.getSettings().companionPosition?.[role];
        if (!saved) return null;
        const size = companionSizesNow()[role];
        const visible = screen.getAllDisplays().some(({ workArea: area }) => {
          return (
            saved.x >= area.x - size.width + 80 &&
            saved.x <= area.x + area.width - 80 &&
            saved.y >= area.y &&
            saved.y <= area.y + area.height - 40
          );
        });
        return visible ? { ...saved, ...size } : null;
      }
      function applyLayout(
        roles: CompanionRole[],
        next: ReturnType<typeof layoutCompanions>,
      ) {
        for (const role of roles) {
          const window = companionWindow(role);
          if (!window || window.isDestroyed() || userMoved.has(role)) continue;
          window.setBounds(
            savedPosition(role) ??
              (role === "info" ? gameSide() : null) ??
              next[role],
          );
        }
      }
      function gameSide() {
        const bounds = recognition.state.gameWindow;
        if (!bounds || client.state.phase !== "InProgress") return null;
        const game = screen.screenToDipRect(null, bounds);
        return besideGame(
          game,
          screen.getDisplayMatching(game).workArea,
          companionSizesNow().info,
        );
      }
      function alignGameInfo() {
        if (
          !infoWindow ||
          infoWindow.isDestroyed() ||
          !infoWindow.isVisible() ||
          userMoved.has("info") ||
          savedPosition("info")
        )
          return;
        const dest = gameSide();
        if (!dest) return;
        const before = infoWindow.getBounds();
        if (before.x !== dest.x || before.y !== dest.y)
          infoWindow.setBounds(dest);
      }
      async function placeCompanions(roles: CompanionRole[]) {
        const rect = await clientWindowRect();
        if (rect) lastClientRect = rect;
        applyLayout(roles, layoutCompanions(rect ?? lastClientRect));
      }
      function updateCompanionWindows() {
        const enabled = storage.getSettings().companionWindows !== false;
        const appearing: CompanionRole[] = [];
        for (const role of ["picker", "info"] as const) {
          const window = companionWindow(role);
          if (!window || window.isDestroyed()) continue;
          if (readyCompanions.has(role) && companions.visible(role, enabled)) {
            if (!window.isVisible()) appearing.push(role);
          } else if (window.isVisible()) {
            window.hide();
            note(`${role} hide phase=${client.state.phase}`);
          }
        }
        if (!appearing.length) return;
        // 先按上次已知的客户端位置同步排好并立即显示，再异步读取最新位置微调；
        // 显示不依赖任何异步结果，避免窗口因事件密集或读取失败而不出现。
        try {
          applyLayout(appearing, layoutCompanions(lastClientRect));
        } catch (error) {
          note(`layout failed ${(error as Error).message}`);
        }
        for (const role of appearing) companionWindow(role)?.showInactive();
        note(
          `show ${appearing.join("+")} phase=${client.state.phase} ready=${[...readyCompanions].join("+")}`,
        );
        void placeCompanions(appearing).catch((error) =>
          note(`place failed ${(error as Error).message}`),
        );
      }
      // 函数声明会提升，设置保存处理里提前调用也不会触发初始化前访问。
      function repositionCompanions() {
        userMoved.clear();
        lastClientRect = null;
        void placeCompanions(["picker", "info"]).catch(() => {});
      }
      screen.on("display-removed", repositionCompanions);
      screen.on("display-metrics-changed", repositionCompanions);
      /** 悬浮窗：定位到三张卡时盖住整个游戏画面并在卡片上标注，否则显示右上角列表面板。 */
      function updateOverlay() {
        if (!overlay || overlay.isDestroyed()) return;
        const state = recognition.state;
        const bounds = state.gameWindow;
        const options = storage.getSettings();
        const located = Boolean(bounds) && state.slots?.length === 3;
        const vote = Boolean(
          bounds && options.surrenderOverlay && state.surrender,
        );
        const cards =
          client.state.mode === "hex" &&
          (state.status === "recognized" ||
            (located &&
              (state.status === "uncertain" || state.status === "scanning")));
        if (
          !options.overlay ||
          !(vote || cards) ||
          client.state.status !== "connected" ||
          client.state.phase !== "InProgress" ||
          (state.championId && state.championId !== client.state.championId)
        ) {
          if (overlay.isVisible()) overlay.hide();
          return;
        }
        const showAt = (rect: WindowBounds) => {
          if (!overlay || overlay.isDestroyed()) return;
          const before = overlay.getBounds();
          if (
            before.x !== rect.x ||
            before.y !== rect.y ||
            before.width !== rect.width ||
            before.height !== rect.height
          )
            overlay.setBounds(rect);
          if (!overlay.isVisible()) overlay.showInactive();
          // 游戏切回前台会改变顶层窗口顺序。重新置顶不激活助手。
          overlay.moveTop();
        };
        if ((located || vote) && bounds) {
          showAt(screen.screenToDipRect(null, bounds));
          return;
        }
        const point = bounds
          ? screen.screenToDipPoint({
              x: Math.round(bounds.x + bounds.width / 2),
              y: Math.round(bounds.y + bounds.height / 2),
            })
          : screen.getCursorScreenPoint();
        const display = screen.getDisplayNearestPoint(point),
          area = display.workArea;
        showAt({
          x: area.x + area.width - 360,
          y: area.y + 28,
          width: 340,
          height: 365,
        });
      }
      client.on("state", (state) => {
        const previous = companions.snapshot();
        const selected = companions.update(state);
        if (
          previous.championId !== selected.championId ||
          previous.followingClient !== selected.followingClient
        )
          broadcast("assistant:companion", selected);
        freeChest?.update();
        broadcast("assistant:state", { ...state, freeChest: freeChest?.state });
        broadcast("assistant:selection", client.selection);
        updateOverlay();
        updateCompanionWindows();
      });
      // 仅隔离测试使用：环境变量开启时暴露窗口编排状态，可模拟阶段（不向客户端写入）。
      if (process.env.ASSISTANT_TEST_HOOKS === "1")
        Object.assign(globalThis, {
          __assistantTest: {
            companions: () => ({
              trace: [...trace],
              ready: [...readyCompanions],
              moved: [...userMoved],
              visible: (["picker", "info"] as const).map((role) =>
                companions.visible(role, true),
              ),
            }),
            emitState: (patch: Partial<typeof client.state>) =>
              client.emit("state", { ...client.state, ...patch }),
          },
        });
      recognition.on("recognition", (state) => {
        broadcast("assistant:recognition", state);
        if (state.gameWindow) alignGameInfo();
        updateOverlay();
      });
      globalShortcut.register("F6", () => {
        void recognition.scan().catch(() => {});
      });
      recognition.start();
      void client.start();
      app.on("activate", showMain);
    })
    .catch(() => {
      app.quit();
    });
}
app.on("window-all-closed", () => app.quit());
app.on("before-quit", () => {
  quitting = true;
  tray?.destroy();
  freeChest?.stop();
  client?.stop();
  recognition?.stop();
  globalShortcut.unregisterAll();
  if (overlay && !overlay.isDestroyed()) overlay.destroy();
  if (pickerWindow && !pickerWindow.isDestroyed()) pickerWindow.destroy();
  if (infoWindow && !infoWindow.isDestroyed()) infoWindow.destroy();
  if (hexdataWindow && !hexdataWindow.isDestroyed()) hexdataWindow.destroy();
});
