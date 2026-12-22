// Synthetic fixtures are labelled and excluded from production packaging.
const { contextBridge, ipcRenderer } = require("electron");
const companionMode = process.argv.includes("--fixture-companions");
const invoke = (name, ...args) =>
  ipcRenderer.invoke("fixture:" + name, ...args);
const remote = (name, ...args) =>
  invoke(name, ...args).then((data) => ({ ok: true, data }));
const remoteSubscribe = (name, callback) => {
  const handler = (_event, value) => callback(value);
  ipcRenderer.on("fixture:" + name, handler);
  return () => ipcRenderer.removeListener("fixture:" + name, handler);
};
const listeners = { state: [], settings: [], recognition: [] };
const ok = (data) => Promise.resolve({ ok: true, data });
const unavailable = () =>
  Promise.resolve({ ok: false, error: "本地界面测试未启用此接口" });
const subscribe = (key) => (callback) => {
  listeners[key].push(callback);
  return () => {
    listeners[key] = listeners[key].filter((item) => item !== callback);
  };
};
const emit = (key, data) =>
  listeners[key].forEach((callback) => callback(data));
const state = {
  status: "connected",
  message: "隔离界面测试",
  phase: "InProgress",
  region: "TENCENT",
  platform: "FIXTURE",
  mode: "hex",
  queueId: 2400,
  championId: 202,
  summoner: {
    puuid: "fixture-player",
    summonerId: 1,
    gameName: "测试账号",
    tagLine: "TEST",
    level: 1,
    iconId: 0,
  },
  ranked: [],
  updatedAt: "",
};
const settings = {
  autoAccept: false,
  acceptDelayMs: 1000,
  band: "all",
  mode: "hex",
  position: "ALL",
  tier: 255,
  autoRecognize: true,
  monitor: 0,
  overlay: true,
  hexSource: "aramhex",
  managedRunePage: null,
};
const idle = () => ({
  status: "idle",
  message: "测试：游戏不在前台",
  augmentIds: [],
  rawTexts: [],
  captureId: 0,
  monitor: 0,
  updatedAt: "",
});
let recognition = idle(),
  delay = 0;
let fullAugments = false;
const names = ["测试强化甲", "测试强化乙", "测试强化丙", "测试强化丁"];
const catalog = names.map((name, index) => ({
  id: index + 1,
  name,
  rarity: "gold",
}));
const perks = [8005, 9111, 9104, 8014, 8139, 8140, 5008, 5008, 5011];
const runeCalls = [];
const notes = new Map();
const toolCalls = [];
const chat = { availability: "chat", statusMessage: "测试签名" };
// 合成的 aramgg 数据：只用于隔离界面测试，不代表真实统计。
const aramggStatus = {
  configured: true,
  masked: "••••TEST",
  gamePatch: "fixture",
  dataVersion: "fixture.1",
  creditsRemaining: 200,
  creditsDaily: 200,
  error: null,
  public: {
    available: true,
    dataVersion: "fixture.2",
    generatedAt: "2026-10-29T00:00:00Z",
    current: 1,
    synced: 2,
    total: 2,
    host: "fixture.invalid",
    stale: false,
    error: null,
  },
};
const aramggRow = (id, rank, tier, winRate) => ({
  id,
  name: names[id - 1],
  rarity: "gold",
  iconUrl: null,
  tier,
  rank,
  total: 4,
  winRate,
  games: winRate === null ? null : 300 + id,
  pickRate: 0.05,
});
const aramggChampion = (championId) => ({
  source: {
    name: "aramgg 隔离测试数据",
    gamePatch: "fixture",
    dataVersion: "fixture.1",
    date: "2026-10-29",
    stale: false,
    latestVersion: "fixture.2",
    via: "public",
  },
  championId,
  tier: 2,
  winRate: 0.51,
  pickRate: 0.1,
  augments: [
    aramggRow(3, 1, 1, 0.56),
    aramggRow(1, 2, 2, 0.53),
    aramggRow(4, 3, 3, null),
    aramggRow(2, 4, 5, 0.47),
  ],
  trios: [
    {
      ids: [1, 2, 3],
      names: [names[0], names[1], names[2]],
      games: 200,
      winRate: 0.6,
      pickRate: null,
    },
  ],
  builds: [],
});
let recommendationDelay = 0;
let historyDelay = 0;
const fixturePlayers = () => [
  {
    puuid: state.summoner?.puuid || "fixture-player",
    name: (state.summoner?.gameName || "测试账号") + "#TEST",
    championId: 202,
    teamId: 100,
    win: true,
    kills: 8,
    deaths: 2,
    assists: 12,
    items: [],
    damage: 25000,
    gold: 13000,
    cs: 100,
  },
  {
    puuid: "fixture-peer",
    name: "测试队友#TEST",
    championId: 22,
    teamId: 100,
    win: true,
    kills: 5,
    deaths: 3,
    assists: 14,
    items: [],
    damage: 21000,
    gold: 11000,
    cs: 90,
  },
  {
    puuid: "fixture-opponent",
    name: "测试对手#TEST",
    championId: 99,
    teamId: 200,
    win: false,
    kills: 3,
    deaths: 8,
    assists: 9,
    items: [],
    damage: 15000,
    gold: 9000,
    cs: 80,
  },
];
/** 十人实时布局场景（FIXTURE_LIVE_FULL=1）：纯合成数据，只用于检查版面。 */
const liveFull = process.env.FIXTURE_LIVE_FULL === "1";
const liveCalls = [];
let lookupDelay = 0;
let nextDetail = {};
const fullIds = Array.from({ length: 10 }, (_, index) =>
  index === 0 ? "fixture-player" : "fixture-full-" + index,
);
const fullLivePlayers = () =>
  fullIds.map((puuid, index) => ({
    key: "live:" + index,
    puuid: [3, 7, 9].includes(index) ? null : puuid,
    riotId: index === 7 ? null : `合成玩家名字较长${index}#${1000 + index}`,
    championId: [202, 22, 99][index % 3],
    teamId: index < 5 ? 100 : 200,
    kills: index,
    deaths: 3,
    assists: 10 - index,
    level: 8 + index,
    items: [],
    isSelf: index === 0,
    identityHidden: index === 7,
  }));
const fullHistory = (puuid) => {
  const index = fullIds.indexOf(puuid);
  // 玩家 1、2 共用前几场对局，用来显示预组队边框。
  const shared = index === 1 || index === 2;
  return Array.from({ length: 20 }, (_, game) => ({
    id: String(
      shared && game < 3 ? 700000 + game : 600000 + index * 100 + game,
    ),
    queueId: game % 4 === 3 ? 450 : 3270,
    mode: game % 4 === 3 ? "ARAM" : "KIWI",
    date: "2026-10-29T00:00:00Z",
    duration: 1200,
    private: false,
    remake: false,
    players: [
      {
        puuid,
        name: "合成玩家",
        championId: [202, 22, 99][(index + game) % 3],
        teamId: 100,
        win: (index + game) % 3 !== 0,
        kills: game,
        deaths: 1 + (game % 5),
        assists: 20 - game,
        items: [],
        damage: 1000,
        gold: 1000,
        cs: 10,
      },
    ],
  }));
};
const fixtureMatch = () => ({
  id: "100001",
  queueId: 3270,
  mode: "KIWI",
  date: "2026-10-29T00:00:00Z",
  duration: 1200,
  players: fixturePlayers(),
  private: false,
  remake: false,
});
// 单局详情通过与正式接口一致的数字编号读取，允许模拟慢响应、错场与权限失败。
function fullDetail(id) {
  const game = Number(id) % 100;
  const encounter = Number(id) >= 800000;
  const index = encounter ? 4 : Number(id) >= 700000 ? 1 : Math.floor((Number(id) - 600000) / 100);
  const match = fullHistory(fullIds[index])[game];
  const self = match.players[0];
  const players = Array.from({length: 10}, (_, i) => ({
    ...self,
    name: `历史玩家${i}#${2000 + i}`,
    puuid: "historical-" + i,
    championId: [22,99,202][i%3],
    kills: 6 + i,
    deaths: 4 + i,
    assists: 12 - i,
    damage: 25100 - i*800,
    gold: 11200 + i*500,
    cs: 85 - i,
    level: 18,
    damageTaken: 12345,
    augments: i % 2 ? [1,2,3] : [],
    teamId: i < 5 ? 100 : 200,
    win: i < 5 ? self.win : !self.win,
  }));
  Object.assign(players[0], self, {name: fullLivePlayers()[index].riotId});
  if (Number(id) >= 700000 && !encounter)
    Object.assign(players[1], {puuid:fullIds[2], name:fullLivePlayers()[2].riotId});
  if (encounter) {
    Object.assign(players[0], {kills:7, deaths:1, assists:17, championId:22, win:false});
    Object.assign(players[5], {puuid:fullIds[0], name:"测试账号#TEST", championId:202,win:true});
    match.date = "2026-10-27T00:00:00Z";
  }
  return {...match,id,players};
}
const source = (band) => ({
  id: "fixture",
  name: "本地测试数据",
  url: "https://example.invalid/fixture",
  mode: "hex",
  date: null,
  patch: "fixture",
  band,
  license: "仅测试",
});
const api = {
  getState: () => ok(state),
  freeChest: (command) => {
    if (command.action === "login")
      state.freeChest = { status: "ready", area: command.area, enabled: false };
    if (command.action === "enable") {
      state.freeChest.enabled = command.enabled;
      if (command.enabled) Object.assign(state.freeChest, { status: "claimed", essence: 40 });
    }
    if (command.action === "check" && state.freeChest.enabled)
      throw Error("Read-only check must be used while disabled");
    if (["refresh", "check"].includes(command.action) && state.freeChest.status !== "pending")
      state.freeChest.status = "ready";
    if (command.action === "unlink")
      state.freeChest = { status: "idle", area: null, enabled: false };
    emit("state", state);
    return ok();
  },
  getSettings: () => ok(settings),
  saveSettings: (patch) => {
    Object.assign(settings, patch);
    emit("settings", settings);
    if (
      Object.keys(patch).every((key) =>
        ["hexSource", "closeAction", "appearance"].includes(key),
      )
    )
      return ok(settings);
    recognition = idle();
    emit("recognition", recognition);
    return ok(settings);
  },
  getCatalog: () =>
    ok({
      champions: [
        { id: 202, name: "测试英雄一", alias: "Jhin", title: "测试", icon: "" },
        { id: 22, name: "测试英雄二", alias: "Ashe", title: "测试", icon: "" },
        { id: 99, name: "测试英雄三", alias: "Lux", title: "测试", icon: "" },
      ],
      items: {},
      perks: Object.fromEntries(
        perks.map((id) => [id, { name: `测试符文${id}`, icon: "" }]),
      ),
      version: "fixture",
    }),
  getSelection: () =>
    ok({
      members: [],
      bench: liveFull && state.phase === "ChampSelect" ? [22, 99] : [],
      localCellId: null,
      championId: 202,
    }),
  getOverview: (query) =>
    ok({
      source: source(query.band),
      bands: [
        { id: "all", name: "全部样本" },
        { id: "mid", name: "中分" },
      ],
      heroes: [202, 22].map((championId, index) => ({
        championId,
        games: 100,
        winRate: 0.5,
        pickRate: 0.1,
        rank: index + 1,
      })),
    }),
  getAugments: (championId, band) =>
    ok({
      source: source(band),
      championId,
      baseline: 0.5,
      catalog,
      exposure: "隔离测试数据",
      augments: catalog.map((augment) => ({
        augment,
        wins: 50 + augment.id,
        games: 100,
        winRate: 0.5 + augment.id / 100,
        pickRate: 0.1,
        smoothedWinRate: 0.5 + augment.id / 400,
        delta: augment.id / 400,
        lowSample: augment.id === 4,
      })),
    }),
  getRecognition: () => ok(recognition),
  setManualAugments: async (ids) => {
    const waiting = delay;
    delay = 0;
    if (waiting) await new Promise((resolve) => setTimeout(resolve, waiting));
    return {
      ok: true,
      data: {
        ...idle(),
        status: "recognized",
        message: "手动比较",
        augmentIds: ids,
      },
    };
  },
  getDisplays: () =>
    ok([{ id: 0, name: "测试显示器", width: 1920, height: 1080 }]),
  getRating: () =>
    ok({
      provider: "hexdata",
      status: "needs-authorization",
      score: null,
      percentile: null,
      date: null,
      message: "隔离测试不查询评分",
      url: "https://hexdata.com.cn/matchmaking-position",
    }),
  getRecommendation: async (championId, query) => {
    const wait = recommendationDelay;
    recommendationDelay = 0;
    if (wait) await new Promise((resolve) => setTimeout(resolve, wait));
    return ok({
      source: { ...source(query.band), mode: query.mode },
      championId,
      position: query.position,
      starting: [],
      boots: [],
      core: [],
      later: [],
      skills: [],
      unavailable: [],
      runes: [
        {
          label: "测试符文方案" + championId,
          perks,
          primaryStyleId: 8000,
          subStyleId: 8100,
          games: 100,
          winRate: 0.5,
          pickRate: 0.1,
        },
      ],
    });
  },
  getHistory: async (puuid) => {
    if (liveFull) {
      liveCalls.push("history:" + puuid);
      if (puuid === fullIds[4])
        return {
          ok: false,
          code: "HISTORY_FORBIDDEN",
          error: "当前账号无权查看这位玩家的战绩。",
        };
      return ok({
        matches: puuid === fullIds[5] ? [] : fullHistory(puuid),
        nextIndex: 20,
        hasMore: false,
        source: puuid === fullIds[6] ? "cache" : "sgp",
        warning: null,
        fetchedAt: "2026-10-29T00:00:00Z",
      });
    }
    const delay = historyDelay;
    historyDelay = 0;
    const result = {
      matches: [fixtureMatch()],
      nextIndex: 20,
      hasMore: false,
      source: "sgp",
      warning: null,
      fetchedAt: "2026-10-29T00:00:00Z",
    };
    if (delay) await new Promise((resolve) => setTimeout(resolve, delay));
    return ok(result);
  },
  getMatch: async (id) => {
    if (!liveFull) return ok(fixtureMatch());
    liveCalls.push("match:" + id);
    const { delay, failure } = nextDetail;
    nextDetail = {};
    if (delay) await new Promise((resolve) => setTimeout(resolve, delay));
    if (failure === "unavailable")
      return { ok: false, code: "NO_DATA", error: "单局详情尚未生成。" };
    const detail = fullDetail(id);
    if (failure === "mismatch") detail.id = "900000";
    if (failure === "private") detail.private = true;
    if (failure === "no-owner")
      detail.players = detail.players.filter((p) => p.puuid !== fullIds[0]);
    if (failure === "no-player") detail.players.shift();
    return ok(detail);
  },
  findSummoner: async (name) => {
    const index = liveFull
      ? fullLivePlayers().findIndex((p) => p.riotId === name)
      : -1;
    if (liveFull) {
      liveCalls.push("lookup:" + name);
      if (lookupDelay)
        await new Promise((resolve) => setTimeout(resolve, lookupDelay));
    }
    return ok({
      puuid:
        index >= 0
          ? fullIds[index]
          : name.startsWith("测试队友")
            ? "fixture-peer"
            : "fixture-opponent",
      summonerId: 2,
      gameName: name.split("#")[0],
      tagLine: index === 9 ? "different" : name.split("#")[1] || "TEST",
      level: 88,
      iconId: 0,
    });
  },
  getRanked: () =>
    ok([
      {
        queue: "RANKED_SOLO_5x5",
        tier: "GOLD",
        division: "II",
        wins: 12,
        losses: 8,
        lp: 35,
      },
    ]),
  getLiveGame: () =>
    ok({
      status:
        state.phase === "InProgress"
          ? "live"
          : liveFull && state.phase === "ChampSelect"
            ? "selection"
            : "idle",
      mode: state.mode,
      phase: state.phase,
      gameTime: state.phase === "InProgress" ? 600 : null,
      message: "隔离实时对局数据",
      updatedAt: "",
      players:
        liveFull && ["InProgress", "ChampSelect"].includes(state.phase)
          ? fullLivePlayers().slice(0, state.phase === "ChampSelect" ? 5 : 10)
          : state.phase === "InProgress"
            ? fixturePlayers().map((player, index) => ({
                key: String(index),
                puuid: index === 2 ? null : player.puuid,
                riotId: index === 2 ? null : player.name,
                championId: player.championId,
                teamId: player.teamId,
                kills: player.kills,
                deaths: player.deaths,
                assists: player.assists,
                level: 10,
                items: player.items,
                isSelf: index === 0,
                identityHidden: index === 2,
              }))
            : [],
    }),
  applyRunes: (championId, query, index, expectedPerks) => {
    runeCalls.push({ championId, query, index, perks: expectedPerks });
    return ok({ pageId: 7 });
  },
  scanAugments: unavailable,
  mainWindow: (action) => remote("window", "main:" + action),
  getPlayerNote: (puuid) => ok(notes.get(puuid) ?? null),
  savePlayerNote: (input) => {
    if (!input.tag && !input.note.trim()) {
      notes.delete(input.puuid);
      return ok(null);
    }
    const value = {
      ...input,
      note: input.note.trim(),
      platform: state.platform,
      updatedAt: "2026-10-29T00:00:00Z",
    };
    notes.set(input.puuid, value);
    return ok(value);
  },
  listPlayerNotes: () => ok([...notes.values()]),
  deletePlayerNote: (puuid) => {
    notes.delete(puuid);
    return ok(undefined);
  },
  getEncounters: (puuid) => {
    if (liveFull && puuid === fullIds[4]) {
      const game = {
        matchId: "800001",
        date: "2026-10-27T00:00:00Z",
        queueId: 2400,
        mode: "KIWI",
        sameTeam: false,
        win: true,
        myChampionId: 202,
        theirChampionId: 22,
      };
      return ok({
        puuid,
        name: "同局玩家",
        total: 2,
        games: [
          {
            ...game,
            theirScore: { win: false, kills: 7, deaths: 1, assists: 17 },
          },
          {
            ...game,
            sameTeam: true,
            matchId: "800002",
            date: "2026-10-21T00:00:00Z",
          },
        ],
      });
    }
    const match = fixtureMatch();
    const self = match.players.find(
      (player) => player.puuid === state.summoner?.puuid,
    );
    const other = match.players.find((player) => player.puuid === puuid);
    const games =
      self && other
        ? [
            {
              matchId: match.id,
              date: match.date,
              queueId: match.queueId,
              mode: match.mode,
              sameTeam: other.teamId === self.teamId,
              win: self.win,
              myChampionId: self.championId,
              theirChampionId: other.championId,
            },
          ]
        : [];
    return ok({ puuid, name: other?.name ?? "", total: games.length, games });
  },
  clearEncounters: () => ok(undefined),
  // 工具集：合成数据，记录调用但不连接任何客户端。
  getRerollState: () =>
    ok({ available: true, remaining: 2, current: 202, reason: "可以重随" }),
  reroll: () => {
    toolCalls.push("reroll");
    return ok({ previous: 202 });
  },
  restartClientUx: () => {
    toolCalls.push("restart-ux");
    return ok(undefined);
  },
  fixClientWindow: () => {
    toolCalls.push("fix-window");
    return ok({ width: 1280, height: 720 });
  },
  getFriends: () =>
    ok([
      {
        puuid: "fixture-friend",
        name: "测试好友#TEST",
        availability: "dnd",
        inGame: true,
        gameStatus: "inGame",
        queue: "KIWI",
        championId: 202,
        statusMessage: "",
        spectatable: true,
      },
      {
        puuid: "fixture-friend-2",
        name: "离线好友#TEST",
        availability: "offline",
        inGame: false,
        gameStatus: "",
        queue: "",
        championId: null,
        statusMessage: "",
        spectatable: false,
      },
    ]),
  spectateFriend: (puuid) => {
    toolCalls.push("spectate:" + puuid);
    return ok(undefined);
  },
  getChatStatus: () => ok({ ...chat }),
  setChatStatus: (patch) => {
    Object.assign(chat, patch);
    toolCalls.push("chat:" + JSON.stringify(patch));
    return ok({ ...chat });
  },
  getAramggStatus: () => ok(aramggStatus),
  saveAramggKey: () => ok(aramggStatus),
  getAramggChampion: (championId) => {
    const data = aramggChampion(championId);
    if (fullAugments) {
      data.augments = Array.from({ length: 237 }, (_, index) => ({
        ...aramggRow(index+1, index + 1, Math.floor(index / 40), index === 1 ? null : .503),
        total: 237, name: "测试海克斯 " + (index+1),
      }));
    }
    return ok(data);
  },
  getAramggAugments: () =>
    ok(
      Object.fromEntries(
        (fullAugments ? [...catalog,{id:238,name:"名录独有强化",rarity:"silver"}] : catalog).map((item) => [
          item.id,
          { name: item.name, rarity: item.rarity, iconUrl: null },
        ]),
      ),
    ),
  onCloseRequest: () => () => {},
  onState: subscribe("state"),
  onSettings: subscribe("settings"),
  onRecognition: subscribe("recognition"),
  getCompanionState: () => remote("companion"),
  getChampionChoices: () =>
    ok({ championIds: [22, 99], kind: "bench", reason: "隔离测试备选席" }),
  selectCompanionChampion: (id) => remote("select-companion", id),
  companionWindow: (action) => remote("window", action),
  chooseChampion: (id) => invoke("choose", id),
  matchmaking: (action) => invoke("matchmaking", action),
  setBerserk: (enabled) => invoke("berserk", enabled),
  saveHexdataScore: (score) => invoke("hexdata-score", score),
  teamStats: (action) => {
    toolCalls.push("team-stats:" + action);
    return ok({ lines: ["隔离测试：队友一 近10场海克斯 6胜4负"] });
  },
  // 隔离测试数据：英雄 202 / 22 的合成平衡调整，不代表真实数值。
  getAramBalance: () =>
    ok({
      champions: {
        202: { dmg_dealt: 0.95, dmg_taken: 1.05 },
        22: { dmg_dealt: 1.05 },
      },
      source: "隔离测试数据",
      license: "test",
      fetchedAt: null,
      stale: false,
    }),
  getUpdateState: () =>
    ok({
      status: process.env.FIXTURE_NO_UPDATE === "1" ? "idle" : "available",
      current: "0.3.0",
      latest: process.env.FIXTURE_NO_UPDATE === "1" ? null : "9.9.9",
      publishedAt: null,
      notes: null,
      pageUrl: "https://github.com/pearljamx/league-assistant-cn/releases",
      progress: null,
      installable: true,
      message: "隔离测试：发现新版本 v9.9.9",
      checkedAt: null,
    }),
  updateAction: (action) => {
    toolCalls.push("update:" + action);
    return unavailable();
  },
  onUpdate: () => () => {},
  onHexdataScore: () => () => {},
  openExternal: (target) => {
    toolCalls.push("open:" + target);
    return ok(undefined);
  },
  onCompanionState: (callback) => remoteSubscribe("companion", callback),
  onSelection: (callback) => remoteSubscribe("selection", callback),
};
if (companionMode)
  Object.assign(api, {
    getState: () => remote("state"),
    getSettings: () => remote("settings"),
    saveSettings: (patch) => remote("settings-save", patch),
    getSelection: () => remote("selection"),
    getRating: () => remote("rating"),
    getChampionChoices: () => remote("choices"),
    onState: (callback) => remoteSubscribe("state", callback),
    onSettings: (callback) => remoteSubscribe("settings", callback),
  });
contextBridge.exposeInMainWorld("assistant", api);
contextBridge.exposeInMainWorld("rendererFixture", {
  liveCalls: () => liveCalls,
  useFullAugments: () => { fullAugments = true; },
  nextDetail: (options) => {
    nextDetail = options;
  },
  delayLookup: (milliseconds) => {
    lookupDelay = milliseconds;
  },
  runeCalls: () => runeCalls,
  toolCalls: () => toolCalls,
  recognition: (patch) => {
    recognition = { ...idle(), ...patch };
    emit("recognition", recognition);
  },
  state: (patch) => {
    if (companionMode) return invoke("patch-state", patch);
    Object.assign(state, patch);
    emit("state", state);
  },
  delayManual: (milliseconds) => {
    delay = milliseconds;
  },
  selection: (patch) => invoke("patch-selection", patch),
  rating: (patch) => invoke("patch-rating", patch),
  delayRating: (milliseconds) => invoke("delay-rating", milliseconds),
  delayRecommendation: (milliseconds) => {
    recommendationDelay = milliseconds;
  },
  delayHistory: (milliseconds) => {
    historyDelay = milliseconds;
  },
  chooseCalls: () => invoke("choose-calls"),
  matchCalls: () => invoke("match-calls"),
  choices: (value) => invoke("patch-choices", value),
  windowActions: () => invoke("window-actions"),
});
