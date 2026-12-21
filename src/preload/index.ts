import { contextBridge, ipcRenderer } from "electron";
import type { AssistantApi } from "../shared/types";

const invoke = (name: string, ...args: unknown[]) =>
  ipcRenderer.invoke("assistant:" + name, ...args);
const subscribe = (event: string, callback: (value: any) => void) => {
  const handler = (_: unknown, value: any) => callback(value);
  ipcRenderer.on(event, handler);
  return () => ipcRenderer.removeListener(event, handler);
};
const api: AssistantApi = {
  getState: () => invoke("state"),
  freeChest: (command, view) => invoke("free-chest", { command, view }),
  getSettings: () => invoke("settings"),
  saveSettings: (patch) => invoke("settings-save", patch),
  getCatalog: () => invoke("catalog"),
  getSelection: () => invoke("selection"),
  getLiveGame: () => invoke("live-game"),
  getChampionChoices: () => invoke("champion-choices"),
  chooseChampion: (id) => invoke("champion-choose", id),
  matchmaking: (action) => invoke("matchmaking", action),
  setBerserk: (enabled) => invoke("berserk", enabled),
  saveHexdataScore: (score) => invoke("hexdata-score-save", score),
  teamStats: (action) => invoke("team-stats", action),
  getAramBalance: () => invoke("aram-balance"),
  getUpdateState: () => invoke("update-state"),
  updateAction: (action) => invoke("update-action", action),
  onUpdate: (callback) => subscribe("assistant:update", callback),
  onHexdataScore: (callback) => subscribe("assistant:hexdata-score", callback),
  getCompanionState: () => invoke("companion-state"),
  selectCompanionChampion: (id) => invoke("companion-select", id),
  companionWindow: (action) => invoke("companion-window", action),
  getOverview: (query) => invoke("overview", query),
  getRecommendation: (championId, query) =>
    invoke("recommendation", championId, query),
  getAugments: (championId, band) => invoke("augments", championId, band),
  getHistory: (puuid, start) => invoke("history", puuid, start),
  getMatch: (id) => invoke("match", id),
  findSummoner: (id) => invoke("summoner", id),
  getRanked: (puuid) => invoke("ranked", puuid),
  applyRunes: (championId, query, index, expectedPerks) =>
    invoke("runes", championId, query, index, expectedPerks),
  getRating: (riotId) => invoke("rating", riotId),
  openExternal: (target, riotId) => invoke("open", target, riotId),
  getRecognition: () => invoke("recognition"),
  scanAugments: () => invoke("scan"),
  setManualAugments: (ids) => invoke("manual", ids),
  getDisplays: () => invoke("displays"),
  mainWindow: (action) => invoke("main-window", action),
  getPlayerNote: (puuid) => invoke("player-note", puuid),
  savePlayerNote: (note) => invoke("player-note-save", note),
  listPlayerNotes: () => invoke("player-notes"),
  deletePlayerNote: (puuid) => invoke("player-note-delete", puuid),
  getEncounters: (puuid) => invoke("encounters", puuid),
  clearEncounters: () => invoke("encounters-clear"),
  getRerollState: () => invoke("toolkit-reroll-state"),
  reroll: () => invoke("toolkit-reroll"),
  restartClientUx: () => invoke("toolkit-restart-ux"),
  fixClientWindow: () => invoke("toolkit-fix-window"),
  getFriends: () => invoke("toolkit-friends"),
  spectateFriend: (puuid) => invoke("toolkit-spectate", puuid),
  getChatStatus: () => invoke("toolkit-chat"),
  setChatStatus: (patch) => invoke("toolkit-chat-save", patch),
  getAramggStatus: () => invoke("aramgg-status"),
  saveAramggKey: (key) => invoke("aramgg-key-save", key),
  getAramggChampion: (id) => invoke("aramgg-champion", id),
  getAramggAugments: () => invoke("aramgg-augments"),
  onState: (callback) => subscribe("assistant:state", callback),
  onSelection: (callback) => subscribe("assistant:selection", callback),
  onSettings: (callback) => subscribe("assistant:settings", callback),
  onRecognition: (callback) => subscribe("assistant:recognition", callback),
  onCompanionState: (callback) => subscribe("assistant:companion", callback),
  onCloseRequest: (callback) =>
    subscribe("assistant:close-request", () => callback()),
};
contextBridge.exposeInMainWorld("assistant", api);
