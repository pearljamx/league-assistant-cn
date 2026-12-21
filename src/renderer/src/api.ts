import type {
  AssistantApi,
  ConnectionState,
  Result,
  Settings,
} from "../../shared/types";

// Browser preview is explicitly disconnected. It never invents accounts or game statistics.
const unavailable = async (): Promise<Result<any>> => ({
  ok: false,
  error: "此功能需要桌面版连接本机国服客户端。",
  code: "DESKTOP_REQUIRED",
});
const state: ConnectionState = {
  status: "disconnected",
  message: "浏览器预览 · 请启动桌面版连接客户端",
  phase: "None",
  region: null,
  platform: null,
  mode: "rift",
  queueId: null,
  summoner: null,
  ranked: [],
  championId: null,
  updatedAt: "",
};
const settings: Settings = {
  autoAccept: false,
  acceptDelayMs: 1000,
  band: "all",
  mode: "rift",
  position: "ALL",
  tier: 255,
  autoRecognize: false,
  monitor: 0,
  overlay: true,
  companionWindows: true,
  closeAction: "ask",
  hexSource: "aramgg",
  managedRunePage: null,
};
const preview: AssistantApi = {
  getState: async () => ({ ok: true, data: state }),
  freeChest: unavailable,
  getSettings: async () => ({ ok: true, data: settings }),
  // 浏览器预览只允许在当前页面预览配色，所有游戏操作仍需桌面版。
  saveSettings: async (patch) => {
    if (patch.appearance && Object.keys(patch).length === 1) {
      settings.appearance = patch.appearance;
      return { ok: true, data: { ...settings } };
    }
    return unavailable();
  },
  getCatalog: async () => ({
    ok: true,
    data: { champions: [], items: {}, perks: {}, version: null },
  }),
  getSelection: async () => ({
    ok: true,
    data: { members: [], bench: [], localCellId: null, championId: null },
  }),
  getChampionChoices: async () => ({
    ok: true,
    data: {
      championIds: [],
      kind: "none",
      reason: "请使用桌面版连接国服客户端",
    },
  }),
  getLiveGame: async () => ({
    ok: true,
    data: {
      status: "idle",
      mode: "rift",
      phase: "None",
      gameTime: null,
      players: [],
      message: "请使用桌面版连接国服客户端",
      updatedAt: "",
    },
  }),
  chooseChampion: unavailable,
  matchmaking: unavailable,
  setBerserk: unavailable,
  saveHexdataScore: unavailable,
  teamStats: unavailable,
  getAramBalance: unavailable,
  getUpdateState: unavailable,
  updateAction: unavailable,
  onUpdate: () => () => {},
  onHexdataScore: () => () => {},
  getCompanionState: async () => ({
    ok: true,
    data: { championId: null, followingClient: true },
  }),
  selectCompanionChampion: unavailable,
  companionWindow: unavailable,
  getOverview: unavailable,
  getRecommendation: unavailable,
  getAugments: unavailable,
  getHistory: unavailable,
  getMatch: unavailable,
  findSummoner: unavailable,
  getRanked: unavailable,
  applyRunes: unavailable,
  getRating: async () => ({
    ok: true,
    data: {
      provider: "hexdata",
      status: "needs-authorization",
      score: null,
      percentile: null,
      date: null,
      message: "Hexdata 海斗分直连待正式接入资料与授权。",
      url: "https://hexdata.com.cn/matchmaking-position",
    },
  }),
  openExternal: unavailable,
  getRecognition: async () => ({
    ok: true,
    data: {
      status: "idle",
      message: "等待海克斯三选一",
      augmentIds: [],
      rawTexts: [],
      captureId: 0,
      monitor: 0,
      updatedAt: "",
    },
  }),
  scanAugments: unavailable,
  setManualAugments: unavailable,
  getDisplays: async () => ({
    ok: true,
    data: [{ id: 0, name: "自动跟随游戏窗口", width: 0, height: 0 }],
  }),
  mainWindow: unavailable,
  getPlayerNote: async () => ({ ok: true, data: null }),
  savePlayerNote: unavailable,
  listPlayerNotes: async () => ({ ok: true, data: [] }),
  deletePlayerNote: unavailable,
  getEncounters: unavailable,
  clearEncounters: unavailable,
  getRerollState: unavailable,
  reroll: unavailable,
  restartClientUx: unavailable,
  fixClientWindow: unavailable,
  getFriends: unavailable,
  spectateFriend: unavailable,
  getChatStatus: unavailable,
  setChatStatus: unavailable,
  getAramggStatus: async () => ({
    ok: true,
    data: {
      configured: false,
      masked: null,
      gamePatch: null,
      dataVersion: null,
      creditsRemaining: null,
      creditsDaily: null,
      public: null,
      error: null,
    },
  }),
  saveAramggKey: unavailable,
  getAramggChampion: unavailable,
  getAramggAugments: unavailable,
  onCloseRequest: () => () => {},
  onState: () => () => {},
  onSelection: () => () => {},
  onSettings: () => () => {},
  onRecognition: () => () => {},
  onCompanionState: () => () => {},
};
export const api = window.assistant ?? preview;
export async function unwrap<T>(request: Promise<Result<T>>): Promise<T> {
  const result = await request;
  if (!result.ok) throw new Error(result.error || "请求未完成");
  return result.data as T;
}
