import { createHash } from "node:crypto";
import { z } from "zod";
import { validChestArea, type ChestState } from "../shared/free-chest";
import type { Client } from "./client";
import type { Storage } from "./storage";
import type { TencentStore } from "./providers/tencent-store";
import { AppError } from "./errors";

const areaId = z.number().int().refine(validChestArea);
const command = z.discriminatedUnion("action", [
  z
    .object({
      action: z.literal("login"),
      area: areaId,
      site: z.enum(["league", "shop"]).optional(),
    })
    .strict(),
  z.object({ action: z.literal("check") }).strict(),
  z.object({ action: z.literal("enable"), enabled: z.boolean() }).strict(),
  z.object({ action: z.literal("refresh") }).strict(),
  z.object({ action: z.literal("unlink") }).strict(),
]);
const binding = z.object({ area: areaId, enabled: z.boolean() }).strict();
type Binding = z.infer<typeof binding>;
type Receipt = {
  day: string;
  status: "claimed" | "pending" | "sold" | "cancelled";
  essence?: number;
};
type Context = {
  id: string;
  profile: string;
  day: string;
  puuid: string;
  phase: string;
};
type Store = Pick<
  TencentStore,
  "login" | "check" | "claim" | "verify" | "close" | "forget"
>;
const linkKey = (profile: string) => "free-chest-link:" + profile;
const receiptKey = (profile: string, area: number) =>
  "free-chest-receipt:" + profile + ":" + area;
export const chestDay = (now = Date.now()) =>
  new Date(now + 8 * 3600_000).toISOString().slice(0, 10);

/** Per game account, one explicitly selected website session and one store area.
 *  Login and eligibility checks are read-only. Enabling requires a successful check.
 */
export class FreeChest {
  state?: ChestState;
  private active: Context | null = null;
  private revision = 0;
  private view = 0;
  private deliveries = new Map<string, Promise<void>>();
  private stopped = false;
  private lastWrite = Promise.resolve();
  private paused?: { key: string; status: ChestState["status"] };

  constructor(
    private client: Pick<Client, "state" | "sessionGeneration" | "request">,
    private storage: Pick<Storage, "cache" | "put">,
    private store: Store,
    private notify: () => void,
  ) {}

  private context(): Context | null {
    const { state, sessionGeneration } = this.client;
    const { status, region, platform, phase, summoner, autoMatchAt } = state;
    if (
      this.stopped ||
      status !== "connected" ||
      region !== "TENCENT" ||
      !platform ||
      !summoner?.puuid ||
      !["None", "Lobby"].includes(phase) ||
      autoMatchAt != null
    )
      return null;
    const day = chestDay();
    const profile = createHash("sha256")
      .update(platform + ":" + summoner.puuid)
      .digest("hex");
    return {
      id: [sessionGeneration, profile, day, phase].join(":"),
      profile,
      puuid: summoner.puuid,
      day,
      phase,
    };
  }

  private valid(ctx: Context, rev: number) {
    return (
      rev === this.revision &&
      this.active === ctx &&
      this.context()?.id === ctx.id
    );
  }

  private show(status: ChestState["status"], link?: Binding, essence?: number) {
    this.state = {
      view: ++this.view,
      status,
      area: link?.area ?? null,
      enabled: link?.enabled === true,
      essence,
    };
    this.notify();
  }

  private write(key: string, value: Binding | Receipt | null) {
    this.lastWrite = this.lastWrite
      .catch(() => {})
      .then(() => this.storage.put(key, value));
    return this.lastWrite;
  }

  private pause(ctx: Context, link: Binding, status: ChestState["status"]) {
    this.paused = { key: ctx.profile + ctx.day, status };
    this.show(status, link);
  }

  stop() {
    this.stopped = true;
    this.update();
  }

  update() {
    const next = this.context();
    if (this.active?.id === next?.id) return;
    this.active = next;
    const rev = ++this.revision;
    this.store.close();
    this.state = undefined;
    if (!next) return this.notify();
    void this.restore(next, rev).catch(() => {
      if (this.valid(next, rev)) this.show("error");
    });
  }

  private async restore(ctx: Context, rev: number) {
    await this.lastWrite.catch(() => {});
    const saved = await this.storage.cache<Binding>(linkKey(ctx.profile));
    if (!this.valid(ctx, rev)) return;
    const parsed = binding.safeParse(saved?.data);
    if (!parsed.success) return this.show("idle");
    const link = parsed.data;
    if ((await this.consumed(ctx, rev, link)) || !this.valid(ctx, rev)) return;
    if (this.paused?.key === ctx.profile + ctx.day)
      return this.show(this.paused.status, link);
    if (!link.enabled) return this.show("linked", link);
    await this.inspect(ctx, rev, link);
  }

  // Pending is durable: neither a timeout, app restart nor a second click can submit twice.
  private async consumed(ctx: Context, rev: number, link: Binding) {
    const key = receiptKey(ctx.profile, link.area);
    // 切出又切回大厅时，等同一账号正在提交的回执落盘再判断，避免误读中间状态。
    await this.deliveries.get(key)?.catch(() => {});
    if (!this.valid(ctx, rev)) return true;
    const saved = (await this.storage.cache<Receipt>(key))?.data;
    if (!this.valid(ctx, rev)) return true;
    if (saved?.day !== ctx.day || saved.status === "cancelled") return false;
    if (
      saved.status === "claimed" &&
      Number.isSafeInteger(saved.essence) &&
      (saved.essence ?? 0) > 0
    )
      this.show("claimed", link, saved.essence);
    else this.show(saved.status === "sold" ? "sold" : "pending", link);
    return true;
  }

  async command(input: unknown) {
    const cmd = command.parse(input);
    const ctx = this.active,
      current = this.state;
    if (!ctx || !current || !this.valid(ctx, this.revision))
      throw new AppError("请先登录国服并在空闲大厅操作。", "CHEST_INACTIVE");
    const disable = cmd.action === "enable" && !cmd.enabled;
    if (
      current.status === "opening" ||
      current.status === "submitting" ||
      (current.status === "checking" && !disable)
    )
      throw new AppError("正在处理宝箱，请稍候。", "CHEST_BUSY");
    if (cmd.action === "check" && current.enabled)
      throw new AppError("请先关闭自动领取，再单独检查资格。", "CHEST_ENABLED");
    if ((cmd.action === "login" || cmd.action === "unlink") && current.enabled)
      throw new AppError("更换登录前请先关闭自动领取。", "CHEST_ENABLED");
    if (
      cmd.action === "enable" &&
      cmd.enabled &&
      !["ready", "claimed", "sold"].includes(current.status)
    )
      throw new AppError(
        "请先登录官网，核对大区并检查领取资格。",
        "CHEST_UNVERIFIED",
      );
    if (cmd.action === "login" && current.area && cmd.area !== current.area)
      throw new AppError("切换大区前请先解除原有登录。", "CHEST_AREA");
    const area = cmd.action === "login" ? cmd.area : current.area;
    if (!area) throw new AppError("请先选择大区并登录官网。", "CHEST_LOGIN");
    const link = { area, enabled: current.enabled };
    const rev = ++this.revision;
    this.paused = undefined;
    this.show("checking", link);
    try {
      if (cmd.action === "unlink") {
        await this.store.forget(ctx.profile);
        await this.write(linkKey(ctx.profile), null);
        if (this.valid(ctx, rev)) this.show("idle");
        return;
      }
      if (cmd.action === "login") {
        await this.write(linkKey(ctx.profile), link);
        if (!this.valid(ctx, rev)) return;
        this.show("opening", link);
        await this.store.login(ctx.profile, cmd.site);
        if (!this.valid(ctx, rev)) return;
      }
      if (cmd.action === "login" || cmd.action === "check") {
        // Both actions are read-only, even with a cached receipt or a stale UI.
        // A previous receipt cannot prove that the current website session works.
        if (await this.consumed(ctx, rev, link)) {
          if (!this.valid(ctx, rev)) return;
          const receipt = this.state;
          this.show("checking", link);
          const left = await this.store.check(ctx.profile, link.area);
          if (!this.valid(ctx, rev)) return;
          if (left === "login" || left === "error")
            return this.pause(ctx, link, left);
          return this.show(
            receipt?.status ?? "pending",
            link,
            receipt?.essence,
          );
        }
        if (!this.valid(ctx, rev)) return;
        return await this.inspect(ctx, rev, { area, enabled: false });
      }
      if (cmd.action === "enable") {
        link.enabled = cmd.enabled;
        await this.write(linkKey(ctx.profile), link);
        if (!this.valid(ctx, rev)) return;
        if (!link.enabled) {
          this.show(
            current.status === "checking" ? "linked" : current.status,
            link,
            current.essence,
          );
          return;
        }
      }
      if (cmd.action === "refresh" && current.status === "pending") {
        const left = await this.store
          .check(ctx.profile, link.area)
          .catch(() => null);
        if (!this.valid(ctx, rev)) return;
        if (left === "sold") {
          await this.write(receiptKey(ctx.profile, link.area), {
            day: ctx.day,
            status: "sold",
          });
          if (this.valid(ctx, rev)) this.show("sold", link);
        } else this.show("pending", link);
        return;
      }
      if (!this.valid(ctx, rev) || (await this.consumed(ctx, rev, link)))
        return;
      await this.inspect(ctx, rev, link);
    } catch {
      if (this.valid(ctx, rev))
        this.pause(ctx, { area, enabled: current.enabled }, "error");
    }
  }

  private async recheck(ctx: Context, rev: number) {
    const [phase, user, locale] = await Promise.all([
      this.client.request("/lol-gameflow/v1/gameflow-phase"),
      this.client.request("/lol-summoner/v1/current-summoner"),
      this.client.request("/riotclient/region-locale"),
    ]);
    return (
      this.valid(ctx, rev) &&
      phase === ctx.phase &&
      user?.puuid === ctx.puuid &&
      locale?.region === "TENCENT"
    );
  }

  private async inspect(ctx: Context, rev: number, link: Binding) {
    if (!this.valid(ctx, rev)) return;
    this.show("checking", link);
    const { profile, day } = ctx;
    const key = receiptKey(profile, link.area);
    try {
      const left = await this.store.check(profile, link.area);
      if (!this.valid(ctx, rev)) return;
      if (left === "login" || left === "error")
        return this.pause(ctx, link, left);
      if (left === "sold") {
        await this.write(key, { day, status: "sold" });
        if (this.valid(ctx, rev)) this.show("sold", link);
        return;
      }
      const proof = await this.store.verify().catch(() => null);
      if (!this.valid(ctx, rev)) return;
      if (!proof || chestDay(proof.serverTime) !== day)
        return this.pause(ctx, link, "catalog");
      if (!link.enabled) return this.show("ready", link);
      const delivery = this.deliver(ctx, rev, link, key, proof);
      this.deliveries.set(key, delivery);
      try {
        await delivery;
      } finally {
        this.deliveries.delete(key);
      }
    } catch {
      if (this.valid(ctx, rev)) this.pause(ctx, link, "error");
    }
  }

  private async deliver(
    ctx: Context,
    rev: number,
    link: Binding,
    key: string,
    proof: { serverTime: number; version: string },
  ) {
    const { profile, day } = ctx;
    let pending = false;
    try {
      // Persist before sending. Only an explicit rejection or a pre-dispatch cancellation can clear it.
      await this.write(key, { day, status: "pending" });
      let authorized = false;
      try {
        authorized =
          this.valid(ctx, rev) &&
          (await this.recheck(ctx, rev)) &&
          Math.abs(Date.now() - proof.serverTime) <= 60_000 &&
          chestDay(Date.now() + 30_000) === day;
      } finally {
        if (!authorized) await this.write(key, { day, status: "cancelled" });
      }
      if (!this.valid(ctx, rev)) return;
      if (!authorized) return this.pause(ctx, link, "interrupted");
      pending = true;
      this.show("submitting", link);
      if (!this.valid(ctx, rev)) {
        await this.write(key, { day, status: "cancelled" });
        return;
      }
      const claim = await this.store.claim(profile, link.area, proof.version);
      if (claim.status === "login") {
        await this.write(key, { day, status: "cancelled" });
        if (this.valid(ctx, rev)) this.pause(ctx, link, "login");
        return;
      }
      if (claim.status === "claimed") {
        await this.write(key, {
          day,
          status: "claimed",
          essence: claim.essence,
        });
        if (this.valid(ctx, rev)) this.show("claimed", link, claim.essence);
      } else if (this.valid(ctx, rev)) this.show("pending", link);
    } catch {
      if (this.valid(ctx, rev))
        this.pause(ctx, link, pending ? "pending" : "error");
    }
  }
}
