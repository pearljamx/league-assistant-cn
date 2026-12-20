import { EventEmitter } from "node:events";
import { spawn, type ChildProcessWithoutNullStreams } from "node:child_process";
import { createInterface } from "node:readline";
import { existsSync } from "node:fs";
import { join } from "node:path";
import type { Augment, Recognition, RecognitionSlot } from "../shared/types";
import type { Client } from "./client";
import type { Storage } from "./storage";
import type { AramHexProvider } from "./providers/aramhex";
import { AppError } from "./errors";
import { parseSurrender } from "../shared/surrender";

export const idleRecognition = (): Recognition => ({
  status: "idle",
  message: "等待海克斯三选一",
  augmentIds: [],
  rawTexts: [],
  captureId: 0,
  monitor: 0,
  updatedAt: new Date().toISOString(),
  gameWindow: undefined,
  surrender: undefined,
  waitingCatalog: false,
  championId: null,
  slots: [],
});
/** 只接受三张、坐标都在 0–1 内的卡片位置；任何一项异常都整体丢弃。 */
export function parseSlots(raw: unknown): RecognitionSlot[] {
  if (!Array.isArray(raw) || raw.length !== 3) return [];
  const ratio = (value: unknown) =>
    typeof value === "number" &&
    Number.isFinite(value) &&
    value >= 0 &&
    value <= 1
      ? value
      : null;
  const slots: RecognitionSlot[] = [];
  for (const [index, item] of raw.entries()) {
    const values = ["centerX", "top", "bottom", "width", "badgeY"].map((key) =>
      ratio((item as any)?.[key]),
    );
    if (values.some((value) => value === null)) return [];
    const [centerX, top, bottom, width, badgeY] = values as number[];
    if (top >= bottom) return [];
    const id = Number((item as any)?.id);
    slots.push({
      slot: index,
      augmentId: Number.isInteger(id) && id > 0 ? id : null,
      centerX,
      top,
      bottom,
      width,
      badgeY,
    });
  }
  return slots;
}
export class RecognitionService extends EventEmitter {
  state = idleRecognition();
  private child: ChildProcessWithoutNullStreams | null = null;
  private timer: ReturnType<typeof setTimeout> | null = null;
  private pending = new Map<
    number,
    {
      resolve: (value: any) => void;
      reject: (error: unknown) => void;
      timer: ReturnType<typeof setTimeout>;
      epoch: number;
      command: string;
    }
  >();
  private sequence = 0;
  private epoch = 0;
  private context = "";
  private busy = false;
  private dictionary: Augment[] = [];
  private nextCatalogCheck = 0;
  private stopped = false;
  private retryAt = 0;
  constructor(
    private client: Client,
    private storage: Storage,
    private data: AramHexProvider,
    private root: string,
    private resources: string,
    private packaged: boolean,
  ) {
    super();
    client.on("state", () => this.contextChanged());
  }
  start() {
    this.stopped = false;
    this.contextChanged();
    this.schedule();
  }
  private schedule() {
    if (this.stopped) return;
    if (this.timer) clearTimeout(this.timer);
    // 从上一帧处理结束算起。耗时接近轮询间隔时也留出完整的阅读时间。
    this.timer = setTimeout(async () => {
      this.timer = null;
      if (
        (this.watchCards() || this.watchSurrender()) &&
        !this.busy &&
        Date.now() > this.retryAt
      ) {
        await this.scan(false).catch(() => {});
      }
      this.schedule();
    }, 750);
  }
  stop() {
    this.stopped = true;
    this.epoch++;
    if (this.timer) clearTimeout(this.timer);
    this.timer = null;
    this.child?.kill();
    this.child = null;
    this.rejectPending();
  }
  private active() {
    return (
      this.client.state.status === "connected" &&
      this.client.state.phase === "InProgress" &&
      this.client.state.mode === "hex" &&
      Boolean(this.client.state.championId)
    );
  }
  private watchCards() {
    return (
      this.active() &&
      (this.storage.getSettings().autoRecognize ||
        this.state.status === "recognized" ||
        this.state.status === "uncertain")
    );
  }
  private watchSurrender() {
    const options = this.storage.getSettings();
    const state = this.client.state;
    return Boolean(
      options.overlay &&
        options.surrenderOverlay &&
        state.status === "connected" &&
        state.region === "TENCENT" &&
        state.phase === "InProgress",
    );
  }
  private publish(patch: Partial<Recognition>) {
    this.state = {
      ...this.state,
      ...patch,
      updatedAt: new Date().toISOString(),
    };
    this.emit("recognition", structuredClone(this.state));
  }
  private contextChanged() {
    const { status, region, platform, summoner, phase, mode, championId } =
      this.client.state;
    const { monitor, band, autoRecognize } = this.storage.getSettings();
    const context = [
      status,
      region,
      platform,
      summoner?.puuid,
      phase,
      mode,
      championId,
      monitor,
      band,
      autoRecognize,
      this.watchSurrender(),
    ].join(":");
    if (context === this.context) return;
    this.context = context;
    this.epoch++;
    this.dictionary = [];
    this.nextCatalogCheck = 0;
    this.retryAt = 0;
    // 在读条期初始化本地模型，不截屏，首轮出卡无需再等待冷启动。
    if (
      !this.stopped &&
      status === "connected" &&
      region === "TENCENT" &&
      phase === "GameStart" &&
      mode === "hex" &&
      autoRecognize
    )
      void this.request("prepare").catch(() => {});
    this.publish({
      ...idleRecognition(),
      message: this.active()
        ? "海克斯对局中 · 等待三选一"
        : "仅在海克斯对局中识别；可在数据页手动比较强化",
    });
  }
  settingsChanged() {
    this.contextChanged();
  }
  private rejectPending() {
    for (const item of this.pending.values()) {
      clearTimeout(item.timer);
      item.reject(new AppError("本地识别进程已停止。", "OCR_EXITED"));
    }
    this.pending.clear();
  }
  private launch() {
    if (this.child) return;
    const exe = join(this.resources, "ocr", "league-ocr.exe");
    const python = join(this.root, ".venv-ocr", "Scripts", "python.exe");
    if (this.packaged && !existsSync(exe))
      throw new AppError(
        "当前安装包未包含 OCR 组件，请使用包含识别组件的完整安装包。",
        "OCR_NOT_INSTALLED",
      );
    if (!this.packaged && !existsSync(python))
      throw new AppError(
        "OCR 开发环境未安装。请按 README 配置，或使用完整安装包。",
        "OCR_NOT_INSTALLED",
      );
    const child = spawn(
      this.packaged ? exe : python,
      this.packaged ? [] : [join(this.root, "worker", "recognizer.py")],
      {
        cwd: this.packaged ? this.resources : this.root,
        windowsHide: true,
        stdio: "pipe",
        env: {
          ...process.env,
          PYTHONIOENCODING: "utf-8",
          PYTHONUNBUFFERED: "1",
        },
      },
    );
    this.child = child;
    createInterface({ input: child.stdout }).on("line", (line) => {
      if (this.child !== child) return;
      try {
        const message = JSON.parse(line);
        const pending = this.pending.get(message.requestId);
        if (message.event === "changed") {
          if (
            !pending ||
            pending.command !== "scan" ||
            pending.epoch !== this.epoch ||
            !this.active()
          )
            return;
          const slots = parseSlots(message.slots).map((slot) => ({
            ...slot,
            augmentId: null,
          }));
          this.publish({
            status: "scanning",
            surrender: undefined,
            waitingCatalog: false,
            championId: this.client.state.championId,
            message: slots.length ? "已定位三张卡，正在识别" : "正在识别三选一",
            augmentIds: [],
            rawTexts: [],
            slots,
            gameWindow: message.gameWindow,
          });
          return;
        }
        if (pending) {
          clearTimeout(pending.timer);
          this.pending.delete(message.requestId);
          pending.resolve(message);
        }
      } catch {
        /* Dependency diagnostics must never become UI data. */
      }
    });
    child.stderr.on("data", () => {});
    child.on("error", () => {
      if (this.child !== child) return;
      this.child = null;
      this.rejectPending();
      this.publish({
        ...idleRecognition(),
        status: "error",
        message: "识别组件启动失败，请检查安装是否完整。",
        augmentIds: [],
      });
      this.retryAt = Date.now() + 30000;
    });
    child.on("exit", () => {
      if (this.child !== child) return;
      this.child = null;
      this.rejectPending();
      if (!this.stopped) this.retryAt = Date.now() + 30000;
    });
  }
  private request(command: string, body: any = {}): Promise<any> {
    this.launch();
    const child = this.child!;
    const requestId = ++this.sequence;
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        this.pending.delete(requestId);
        reject(new AppError("识别超时，请重新尝试。", "OCR_TIMEOUT"));
        if (this.child === child) {
          this.child = null;
          this.rejectPending();
          child.kill();
        }
      }, 18000);
      this.pending.set(requestId, {
        resolve,
        reject,
        timer,
        epoch: this.epoch,
        command,
      });
      child.stdin.write(
        JSON.stringify({ command, requestId, ...body }) + "\n",
        (error) => {
          if (error) {
            clearTimeout(timer);
            this.pending.delete(requestId);
            reject(new AppError("无法请求识别组件。", "OCR_PIPE"));
          }
        },
      );
    });
  }
  async displays(): Promise<
    { id: number; name: string; width: number; height: number }[]
  > {
    const message = await this.request("displays");
    return message.displays;
  }
  async scan(force = true): Promise<Recognition> {
    const detectCards = force ? this.active() : this.watchCards();
    const surrender = this.watchSurrender();
    if (!detectCards && (force || !surrender))
      throw new AppError(
        "请在海克斯大乱斗对局中按 F6 识别；游戏需设为无边框或窗口模式。",
        "OCR_INVALID_PHASE",
      );
    if (this.busy) return this.state;
    this.busy = true;
    const epoch = this.epoch;
    try {
      if (
        detectCards &&
        !this.dictionary.length &&
        (force || Date.now() >= this.nextCatalogCheck)
      ) {
        const catalog = await this.data.recognitionCatalog();
        if (epoch !== this.epoch) return this.state;
        this.dictionary = catalog;
        if (!catalog.length) {
          // 首次使用或断网时不让统计下载挡住卡片定位和投降识别。
          this.nextCatalogCheck = Date.now() + 5000;
          void this.data
            .catalog()
            .then((names) => {
              if (epoch === this.epoch && !this.dictionary.length)
                this.dictionary = names;
            })
            .catch(() => {});
        }
      }
      // 自动轮询本身不表示出现了三选一。等当前帧发来定位事件再弹窗。
      if (force && this.state.status !== "recognized")
        this.publish({
          ...idleRecognition(),
          status: "scanning",
          message: "正在检查三选一画面",
        });
      const message = await this.request("scan", {
        context: force
          ? `${epoch}:manual:${++this.sequence}`
          : `${epoch}:${this.dictionary.length}`,
        detectCards,
        surrender,
        dictionary: detectCards
          ? this.dictionary.map(({ id, name }) => ({ id, name }))
          : [],
        monitor: this.storage.getSettings().monitor,
        // 手动识别（F6）在没定位到卡片时退回整块区域 OCR。
        force,
      });
      if (epoch !== this.epoch) return this.state;
      const result = message.result;
      if (
        !result ||
        !["recognized", "uncertain", "idle", "error"].includes(result.status)
      )
        throw new AppError("识别组件返回格式无效。", "OCR_PROTOCOL");
      this.retryAt = 0;
      this.publish({
        status: result.status,
        surrender:
          surrender && result.status === "idle" && result.gameWindow
            ? parseSurrender(result.surrender)
            : undefined,
        message: result.message,
        waitingCatalog:
          result.status === "uncertain" && result.waitingCatalog === true,
        augmentIds:
          result.status === "recognized"
            ? result.cards.map((card: any) => Number(card.id))
            : [],
        rawTexts: result.cards?.map((card: any) => String(card.text)) ?? [],
        slots: ["recognized", "uncertain"].includes(result.status)
          ? parseSlots(result.slots).map((slot) => ({
              ...slot,
              name: this.dictionary.find((row) => row.id === slot.augmentId)
                ?.name,
            }))
          : [],
        captureId: message.requestId,
        championId: this.client.state.championId,
        monitor: result.monitor ?? 0,
        gameWindow: result.gameWindow,
      });
      return this.state;
    } catch (error) {
      if (epoch !== this.epoch) return this.state;
      this.retryAt = Date.now() + 3000;
      this.publish({
        ...idleRecognition(),
        status:
          error instanceof AppError && error.code === "OCR_NOT_INSTALLED"
            ? "unavailable"
            : "error",
        message:
          error instanceof AppError
            ? error.message
            : "识别未完成，请重试或手动选择强化。",
        augmentIds: [],
        rawTexts: [],
        slots: [],
      });
      return this.state;
    } finally {
      this.busy = false;
      if (force && this.timer) this.schedule();
    }
  }
  async manual(ids: number[]): Promise<Recognition> {
    if (new Set(ids).size !== 3 || ids.length !== 3)
      throw new AppError("请选择三个不同的强化。", "INVALID_AUGMENTS");
    const epoch = this.epoch;
    const catalog = await this.data.catalog();
    if (epoch !== this.epoch)
      throw new AppError(
        "英雄或统计分组已变化，请重新选择。",
        "STALE_SELECTION",
      );
    if (ids.some((id) => !catalog.some((item) => item.id === id)))
      throw new AppError(
        "选项中存在当前数据未收录的强化。",
        "INVALID_AUGMENTS",
      );
    // Manual lookup is a renderer comparison, not an observed game frame.
    return {
      ...idleRecognition(),
      status: "recognized",
      message: "手动比较的三个强化",
      augmentIds: [...ids],
    };
  }
}
