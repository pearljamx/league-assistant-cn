import { mkdir, readFile, rename, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { createHash } from "node:crypto";
import type { Settings } from "../shared/types";
import { autoSelectDefaults } from "./auto-select";

export const defaults: Settings = {
  appearance: "system",
  autoAccept: false,
  acceptDelayMs: 1000,
  band: "all",
  mode: "rift",
  position: "ALL",
  tier: 255,
  autoRecognize: true,
  autoRecognizeV2: true,
  monitor: 0,
  overlay: true,
  surrenderOverlay: true,
  companionWindows: true,
  closeAction: "ask",
  hexSource: "aramgg",
  autoSelect: { ...autoSelectDefaults },
  autoMatch: false,
  autoMatchDelayMs: 3000,
  autoMatchMinMembers: 1,
  autoMatchWaitInvites: true,
  autoPlayAgain: false,
  autoSkipHonor: false,
  autoCheckUpdate: true,
  managedRunePage: null,
};
export class Storage {
  private settings: Settings = structuredClone(defaults);
  private writes = Promise.resolve();
  constructor(private directory: string) {}
  async initialize() {
    await mkdir(this.directory, { recursive: true });
    try {
      const value = JSON.parse(
        await readFile(join(this.directory, "settings.json"), "utf8"),
      );
      this.settings = validateSettings(value, defaults);
      // 对局中自动标注海克斯改为默认开启。旧版保存的 false 只是当时的默认值，
      // 新版首次启动时打开一次；之后用户关掉会被记住（标记随设置保存）。
      if (value.autoRecognizeV2 !== true) this.settings.autoRecognize = true;
      this.settings.autoRecognizeV2 = true;
      const page = value.managedRunePage;
      if (
        Number.isInteger(page?.id) &&
        page.id > 0 &&
        typeof page.puuid === "string" &&
        /^[\w-]{1,128}$/.test(page.puuid)
      )
        this.settings.managedRunePage = { id: page.id, puuid: page.puuid };
    } catch {
      /* First run or a damaged settings file: keep safe defaults. */
    }
  }
  getSettings() {
    return structuredClone(this.settings);
  }
  async updateSettings(patch: Partial<Settings>) {
    this.settings = validateSettings(patch, this.settings);
    const snapshot = JSON.stringify(this.settings, null, 2);
    this.writes = this.writes
      .catch(() => {})
      .then(() => this.atomic("settings.json", snapshot));
    await this.writes;
    return this.getSettings();
  }
  async rememberRunePage(page: Settings["managedRunePage"]) {
    this.settings.managedRunePage = page;
    return this.updateSettings({});
  }
  private async atomic(name: string, data: string) {
    await mkdir(this.directory, { recursive: true });
    const target = join(this.directory, name);
    await writeFile(target + ".tmp", data, "utf8");
    await rename(target + ".tmp", target);
  }
  async cache<T>(key: string): Promise<{ data: T; at: number } | null> {
    try {
      return JSON.parse(
        await readFile(join(this.directory, hash(key) + ".json"), "utf8"),
      );
    } catch {
      return null;
    }
  }
  private cacheWrites = new Map<string, Promise<void>>();
  async put<T>(key: string, data: T) {
    const name = hash(key) + ".json";
    const write = (this.cacheWrites.get(name) ?? Promise.resolve())
      .catch(() => {})
      .then(() => this.atomic(name, JSON.stringify({ at: Date.now(), data })));
    this.cacheWrites.set(name, write);
    try {
      await write;
    } finally {
      if (this.cacheWrites.get(name) === write) this.cacheWrites.delete(name);
    }
  }
}
function hash(key: string) {
  return createHash("sha256").update(key).digest("hex").slice(0, 32);
}
export function validateSettings(
  patch: Partial<Settings>,
  base: Settings,
): Settings {
  const next = { ...base };
  if (["system", "light", "dark"].includes(patch.appearance ?? ""))
    next.appearance = patch.appearance!;
  for (const key of [
    "autoAccept",
    "autoRecognize",
    "overlay",
    "surrenderOverlay",
    "companionWindows",
    "autoMatch",
    "autoMatchWaitInvites",
    "autoPlayAgain",
    "autoSkipHonor",
    "autoCheckUpdate",
  ] as const)
    if (typeof patch[key] === "boolean") next[key] = patch[key]!;
  if (
    typeof patch.acceptDelayMs === "number" &&
    Number.isFinite(patch.acceptDelayMs)
  )
    next.acceptDelayMs = Math.max(
      1000,
      Math.min(10000, Math.round(patch.acceptDelayMs)),
    );
  if (
    typeof patch.autoMatchDelayMs === "number" &&
    Number.isFinite(patch.autoMatchDelayMs)
  )
    next.autoMatchDelayMs = Math.max(
      1000,
      Math.min(30000, Math.round(patch.autoMatchDelayMs)),
    );
  if (
    typeof patch.autoMatchMinMembers === "number" &&
    Number.isFinite(patch.autoMatchMinMembers)
  )
    next.autoMatchMinMembers = Math.max(
      1,
      Math.min(5, Math.round(patch.autoMatchMinMembers)),
    );
  if (["all", "casual", "mid", "high"].includes(patch.band ?? ""))
    next.band = patch.band!;
  if (patch.companionSize && typeof patch.companionSize === "object") {
    const size = { ...(base.companionSize ?? {}) };
    for (const role of ["picker", "info"] as const) {
      const value = (patch.companionSize as Record<string, any>)[role];
      if (
        Number.isInteger(value?.width) &&
        Number.isInteger(value?.height) &&
        value.width >= 280 &&
        value.width <= 1200 &&
        value.height >= 300 &&
        value.height <= 1400
      )
        size[role] = { width: value.width, height: value.height };
    }
    next.companionSize = size;
  }
  if (patch.autoSelect && typeof patch.autoSelect === "object") {
    const input = patch.autoSelect as unknown as Record<string, unknown>;
    const value = { ...autoSelectDefaults, ...(base.autoSelect ?? {}) };
    for (const key of ["pick", "ban", "lock", "bench"] as const)
      if (typeof input[key] === "boolean") value[key] = input[key] as boolean;
    for (const key of [
      "pickChampions",
      "banChampions",
      "benchChampions",
    ] as const)
      if (Array.isArray(input[key]))
        value[key] = [
          ...new Set(
            (input[key] as unknown[]).filter(
              (id): id is number =>
                Number.isInteger(id) &&
                (id as number) > 0 &&
                (id as number) <= 100000,
            ),
          ),
        ].slice(0, 10);
    if (
      typeof input.lockDelayMs === "number" &&
      Number.isFinite(input.lockDelayMs)
    )
      value.lockDelayMs = Math.max(
        1000,
        Math.min(20000, Math.round(input.lockDelayMs)),
      );
    next.autoSelect = value;
  }
  // null 表示恢复自动贴靠；其余只接受整数坐标。
  if (patch.companionPosition === null) delete next.companionPosition;
  else if (
    patch.companionPosition &&
    typeof patch.companionPosition === "object"
  ) {
    const position = { ...(base.companionPosition ?? {}) };
    for (const role of ["picker", "info"] as const) {
      const value = (patch.companionPosition as Record<string, any>)[role];
      if (
        Number.isInteger(value?.x) &&
        Number.isInteger(value?.y) &&
        Math.abs(value.x) <= 100000 &&
        Math.abs(value.y) <= 100000
      )
        position[role] = { x: value.x, y: value.y };
    }
    next.companionPosition = position;
  }
  if (["aramgg", "aramhex"].includes(patch.hexSource ?? ""))
    next.hexSource = patch.hexSource!;
  if (["ask", "tray", "quit"].includes(patch.closeAction ?? ""))
    next.closeAction = patch.closeAction!;
  if (["rift", "aram", "hex"].includes(patch.mode ?? ""))
    next.mode = patch.mode!;
  if (
    ["ALL", "TOP", "JUNGLE", "MIDDLE", "BOTTOM", "SUPPORT"].includes(
      patch.position ?? "",
    )
  )
    next.position = patch.position!;
  if (
    [255, 24, 25, 26, 27, 28, 10, 9, 8, 7, 6, 5, 4, 3, 2, 1, 88].includes(
      patch.tier ?? -1,
    )
  )
    next.tier = patch.tier!;
  if (
    Number.isInteger(patch.monitor) &&
    patch.monitor! >= 0 &&
    patch.monitor! < 16
  )
    next.monitor = patch.monitor!;
  return next;
}
