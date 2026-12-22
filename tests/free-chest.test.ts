import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Client } from "../src/main/client";
import type { Storage } from "../src/main/storage";
import { chestDay, FreeChest } from "../src/main/free-chest";
import type { Eligibility, Claim } from "../src/main/providers/tencent-store";
import type { ConnectionState } from "../src/shared/types";

const settle = () => vi.advanceTimersByTimeAsync(1);
const enable = { action: "enable", enabled: true };
const disable = { action: "enable", enabled: false };
const login = { action: "login", area: 1 };
const refresh = { action: "refresh" };
const check = { action: "check" };
const unlink = { action: "unlink" };
const version = "a".repeat(32);
const proof = () => ({ serverTime: Date.now(), version });

function fixture() {
  const state: ConnectionState = {
    phase: "None",
    status: "connected",
    region: "TENCENT",
    platform: "HN1",
    message: "",
    mode: "rift",
    queueId: null,
    ranked: [],
    championId: null,
    updatedAt: "",
    summoner: {
      puuid: "example-player",
      gameName: "测试",
      tagLine: "TAG",
      level: 1,
      summonerId: 1,
      iconId: 0,
    },
  };
  const client = {
    state,
    sessionGeneration: 1,
    request: vi.fn(async (path: string): Promise<any> => {
      if (path === "/lol-gameflow/v1/gameflow-phase") return state.phase;
      if (path === "/riotclient/region-locale") return { region: state.region };
      if (path === "/lol-summoner/v1/current-summoner") return state.summoner;
      throw new Error("unexpected client request");
    }),
  };
  const data = new Map<string, unknown>();
  const cache = vi.fn(async (key: string) => ({
    at: Date.now(),
    data: structuredClone(data.get(key)),
  }));
  const put = vi.fn(async (key: string, value: unknown) => {
    data.set(key, structuredClone(value));
  });
  const store = {
    close: vi.fn(),
    login: vi.fn(async (_profile: string) => {}),
    forget: vi.fn(async (_profile: string) => {}),
    check: vi.fn(
      async (_profile: string, _area: number): Promise<Eligibility> => "ready",
    ),
    verify: vi.fn(
      async (): Promise<ReturnType<typeof proof> | null> => proof(),
    ),
    claim: vi.fn(
      async (
        _profile: string,
        _area: number,
        _version: string,
      ): Promise<Claim> => ({
        status: "claimed",
        essence: 40,
      }),
    ),
  };
  const notify = vi.fn();
  const create = () =>
    new FreeChest(
      client as unknown as Client,
      { cache, put } as unknown as Storage,
      store,
      notify,
    );
  const chest = create();
  const setup = async () => {
    chest.update();
    await settle();
    await chest.command(login);
  };
  return {
    state,
    client,
    data,
    store,
    cache,
    put,
    chest,
    notify,
    setup,
    create,
  };
}

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(new Date("2026-12-22T01:30:00+08:00"));
});
afterEach(() => vi.useRealTimers());

describe("每日免费宝箱的授权与去重", () => {
  it("默认关闭，登录和检查不提交，必须由用户主动启用", async () => {
    const { chest, store, client, data } = fixture();
    chest.update();
    await settle();
    expect(chest.state).toMatchObject({
      status: "idle",
      enabled: false,
      area: null,
    });
    expect(store.check).not.toHaveBeenCalled();
    await expect(chest.command(enable)).rejects.toMatchObject({
      code: "CHEST_UNVERIFIED",
    });
    for (const cmd of [
      { action: "claim" },
      { ...login, area: 999 },
      { ...login, paytype: 1 },
      { ...login, site: "https://example.org" },
      { ...check, enabled: true },
      { ...login, area: "1" },
      { ...enable, goods: 2 },
    ])
      await expect(chest.command(cmd)).rejects.toThrow();
    expect(store.login).not.toHaveBeenCalled();
    await chest.command(login);
    await chest.command(refresh);
    expect(store.check).toHaveBeenCalledTimes(2);
    expect(store.claim).not.toHaveBeenCalled();
    expect(chest.state).toMatchObject({
      status: "ready",
      area: 1,
      enabled: false,
    });
    const profile = store.login.mock.calls[0][0];
    expect(profile).toMatch(/^[a-f0-9]{64}$/);
    expect(JSON.stringify([...data])).not.toContain("example-player");
    store.claim.mockImplementationOnce(async () => {
      expect(data.get("free-chest-receipt:" + profile + ":1")).toEqual({
        day: "2026-12-22",
        status: "pending",
      });
      expect(chest.state?.status).toBe("submitting");
      return { status: "claimed", essence: 40 };
    });
    await chest.command(enable);
    expect(client.request.mock.calls.every((call) => call.length === 1)).toBe(
      true,
    );
    expect(client.request).toHaveBeenCalledTimes(3);
    expect(store.claim).toHaveBeenCalledWith(profile, 1, version);
    expect(chest.state).toMatchObject({
      status: "claimed",
      essence: 40,
      enabled: true,
    });
    await expect(chest.command(unlink)).rejects.toMatchObject({
      code: "CHEST_ENABLED",
    });
    await expect(chest.command(login)).rejects.toMatchObject({
      code: "CHEST_ENABLED",
    });
  });

  it("只检查资格不需要重登，先前的未登录和重启后的会话都能复查", async () => {
    const { chest, store, setup, create } = fixture();
    store.check.mockResolvedValueOnce("login");
    await setup();
    expect(chest.state?.status).toBe("login");
    await chest.command(check);
    expect(chest.state).toMatchObject({ status: "ready", enabled: false });
    chest.stop();
    const next = create();
    next.update();
    await settle();
    expect(next.state?.status).toBe("linked");
    await next.command(check);
    expect(next.state).toMatchObject({ status: "ready", enabled: false });
    expect(store.check).toHaveBeenCalledTimes(3);
    expect(store.login).toHaveBeenCalledOnce();
    expect(store.claim).not.toHaveBeenCalled();
  });

  it("道聚城由用户选择，只检查时不能越区或在开关打开时进入提交路径", async () => {
    const { chest, store } = fixture();
    chest.update();
    await settle();
    await expect(chest.command(check)).rejects.toMatchObject({
      code: "CHEST_LOGIN",
    });
    await chest.command({ ...login, site: "shop" });
    expect(store.login).toHaveBeenCalledWith(expect.any(String), "shop");
    await expect(
      chest.command({ ...login, area: 2, site: "shop" }),
    ).rejects.toMatchObject({ code: "CHEST_AREA" });
    store.check.mockResolvedValueOnce("sold");
    await chest.command(check);
    await chest.command(enable);
    await expect(chest.command(check)).rejects.toMatchObject({
      code: "CHEST_ENABLED",
    });
    expect(store.claim).not.toHaveBeenCalled();
  });

  it("有已用完记录也要重新核验商城登录，检查中换号不能回写旧结果", async () => {
    const { chest, store, setup, state } = fixture();
    store.check.mockResolvedValueOnce("sold");
    await setup();
    store.check.mockResolvedValueOnce("login");
    await chest.command(check);
    expect(chest.state).toMatchObject({ status: "login", enabled: false });
    let resolve!: (result: Eligibility) => void;
    store.check.mockReturnValueOnce(
      new Promise((done) => {
        resolve = done;
      }),
    );
    const waiting = chest.command(check);
    await settle();
    state.summoner!.puuid = "changed";
    chest.update();
    await settle();
    resolve("ready");
    await waiting;
    expect(chest.state).toMatchObject({ status: "idle", area: null });
    expect(store.claim).not.toHaveBeenCalled();
  });

  it("登录失效、今日限购和未知剩余次数都不提交", async () => {
    for (const status of ["login", "sold", "error"] as const) {
      const { chest, store, setup } = fixture();
      store.check.mockResolvedValue(status);
      await setup();
      expect(chest.state?.status).toBe(status);
      if (status === "sold") await chest.command(enable);
      else await expect(chest.command(enable)).rejects.toThrow();
      expect(store.verify).not.toHaveBeenCalled();
      expect(store.claim).not.toHaveBeenCalled();
    }
  });

  it("自动领取前重新检查次数、活动与服务端日期，任何失配都会停下", async () => {
    for (const status of ["sold", "expired", "missing", "network", "date"]) {
      const { store, chest, setup } = fixture();
      await setup();
      if (status === "sold") store.check.mockResolvedValueOnce("sold");
      if (status === "expired") store.check.mockResolvedValueOnce("login");
      if (status === "missing") store.verify.mockResolvedValueOnce(null);
      if (status === "network")
        store.verify.mockRejectedValueOnce(Error("offline"));
      if (status === "date")
        store.verify.mockResolvedValueOnce({
          ...proof(),
          serverTime: Date.now() - 86400000,
        });
      await chest.command(enable);
      expect(chest.state?.status).toBe(
        status === "sold" ? "sold" : status === "expired" ? "login" : "catalog",
      );
      expect(store.claim).not.toHaveBeenCalled();
    }
  });

  it("同一天反复刷新、切阶段、重启和重新登录不重复提交", async () => {
    const { store, chest, setup, create, state } = fixture();
    await setup();
    await chest.command(enable);
    for (const phase of [
      "Lobby",
      "Matchmaking",
      "ChampSelect",
      "InProgress",
      "EndOfGame",
      "None",
    ]) {
      state.phase = phase;
      chest.update();
      await settle();
    }
    expect(chest.state?.status).toBe("claimed");
    await chest.command(refresh);
    await chest.command(disable);
    await chest.command(unlink);
    expect(chest.state?.status).toBe("idle");
    expect(store.forget).toHaveBeenCalledTimes(1);
    await chest.command(login);
    await chest.command(enable);
    chest.stop();
    const other = create();
    other.update();
    await settle();
    expect(other.state?.status).toBe("claimed");
    expect(store.claim).toHaveBeenCalledTimes(1);
  });

  it("回执未知或网络超时保留待确认记录，切换开关与重启均不会重发", async () => {
    for (const lost of [true, false]) {
      const { chest, store, create, setup } = fixture();
      if (lost) store.claim.mockRejectedValueOnce(Error("timeout"));
      else store.claim.mockResolvedValueOnce({ status: "pending" });
      await setup();
      await chest.command(enable);
      expect(chest.state?.status).toBe("pending");
      await chest.command(refresh);
      await chest.command(disable);
      await expect(chest.command(enable)).rejects.toThrow();
      chest.stop();
      const next = create();
      next.update();
      await settle();
      expect(next.state?.status).toBe("pending");
      expect(store.claim).toHaveBeenCalledTimes(1);
    }
  });

  it("待确认可手动核对次数，仅把明确返回零次记为已用完", async () => {
    const { chest, store, setup } = fixture();
    store.claim.mockResolvedValueOnce({ status: "pending" });
    await setup();
    await chest.command(enable);
    store.check.mockRejectedValueOnce(Error("offline"));
    await chest.command(refresh);
    expect(chest.state?.status).toBe("pending");
    store.check.mockResolvedValueOnce("sold");
    await chest.command(refresh);
    expect(chest.state?.status).toBe("sold");
    expect(chest.state?.essence).toBeUndefined();
    expect(store.claim).toHaveBeenCalledTimes(1);
  });

  it("同一账号在提交中切出再回到大厅，最终回执取代落盘的待确认状态", async () => {
    const { chest, store, state, setup } = fixture();
    await setup();
    let finish!: (value: Claim) => void;
    store.claim.mockReturnValueOnce(
      new Promise<Claim>((done) => {
        finish = done;
      }),
    );
    const sent = chest.command(enable);
    await settle();
    expect(chest.state?.status).toBe("submitting");
    state.phase = "Matchmaking";
    chest.update();
    state.phase = "Lobby";
    chest.update();
    await settle();
    finish({ status: "claimed", essence: 80 });
    await sent;
    await settle();
    expect(chest.state).toMatchObject({ status: "claimed", essence: 80 });
    expect(store.claim).toHaveBeenCalledTimes(1);
  });

  it("退出后登录窗口取消时，当天的历史记录不能当成新登录的授权", async () => {
    const { chest, store, setup } = fixture();
    await setup();
    await chest.command(enable);
    await chest.command(disable);
    await chest.command(unlink);
    store.check.mockResolvedValueOnce("login");
    await chest.command(login);
    expect(chest.state?.status).toBe("login");
    await expect(chest.command(enable)).rejects.toThrow();
    expect(store.claim).toHaveBeenCalledTimes(1);
  });

  it("明确的登录失效需用户重新登录，未将拒绝当作成功", async () => {
    const { chest, store, setup } = fixture();
    await setup();
    store.claim.mockResolvedValueOnce({ status: "login" });
    await chest.command(enable);
    expect(chest.state?.status).toBe("login");
    await chest.command(disable);
    await chest.command(login);
    expect(chest.state?.status).toBe("ready");
    expect(store.claim).toHaveBeenCalledTimes(1);
  });

  it("无法保存领取记录时不提交", async () => {
    const { chest, store, put, setup } = fixture();
    await setup();
    put
      .mockImplementationOnce(async () => {})
      .mockRejectedValueOnce(Error("disk full"));
    await chest.command(enable);
    expect(chest.state?.status).toBe("error");
    expect(store.claim).not.toHaveBeenCalled();
  });

  it("北京时间换日只在下次空闲时领取，午夜临近避免跨日写入", async () => {
    const { chest, state, store, setup } = fixture();
    expect(chestDay(Date.parse("2026-12-21T15:59:59Z"))).toBe("2026-12-21");
    expect(chestDay(Date.parse("2026-12-21T16:00:00Z"))).toBe("2026-12-22");
    await setup();
    vi.setSystemTime(new Date("2026-12-22T15:59:55Z"));
    await chest.command(enable);
    expect(chest.state?.status).toBe("interrupted");
    expect(store.claim).not.toHaveBeenCalled();
    state.phase = "InProgress";
    vi.setSystemTime(new Date("2026-12-22T16:00:03Z"));
    chest.update();
    await settle();
    expect(store.claim).not.toHaveBeenCalled();
    state.phase = "Lobby";
    chest.update();
    await settle();
    expect(store.claim).toHaveBeenCalledTimes(1);
    vi.setSystemTime(new Date("2026-12-23T16:00:03Z"));
    chest.update();
    await settle();
    expect(store.claim).toHaveBeenCalledTimes(2);
  });
});

describe("上下文变化必须优先于在途领取", () => {
  it("离线、非国服、未知账号大区、排队、对局或即将匹配不启动", async () => {
    for (const patch of [
      { status: "disconnected" },
      { region: "NA" },
      { platform: null },
      { summoner: null },
      { phase: "ReadyCheck" },
      { phase: "Matchmaking" },
      { phase: "InProgress" },
      { phase: "ChampSelect" },
      { autoMatchAt: Date.now() + 1000 },
    ]) {
      const { chest, store, state } = fixture();
      Object.assign(state, patch);
      chest.update();
      await settle();
      await expect(chest.command(login)).rejects.toMatchObject({
        code: "CHEST_INACTIVE",
      });
      expect(store.login).not.toHaveBeenCalled();
      expect(store.check).not.toHaveBeenCalled();
      expect(store.claim).not.toHaveBeenCalled();
    }
  });

  it("断开、换号、换大区、开始排队、关闭开关和退出均作废等待中的请求", async () => {
    for (const command of [
      "disconnect",
      "switch",
      "region",
      "queue",
      "stop",
      "disable",
      "generation",
    ]) {
      const { chest, client, state, store, setup } = fixture();
      await setup();
      let resolve!: (value: Eligibility) => void;
      store.check.mockReturnValueOnce(
        new Promise<Eligibility>((done) => {
          resolve = done;
        }),
      );
      const pending = chest.command(enable);
      await settle();
      await expect(chest.command(refresh)).rejects.toMatchObject({
        code: "CHEST_BUSY",
      });
      if (command === "disconnect") state.status = "disconnected";
      if (command === "switch") state.summoner!.puuid = "another";
      if (command === "region") state.platform = "HN10";
      if (command === "queue") state.phase = "Matchmaking";
      if (command === "generation") client.sessionGeneration++;
      if (command === "stop") chest.stop();
      if (command === "disable") await chest.command(disable);
      if (command !== "generation") chest.update();
      resolve("ready");
      await pending;
      await settle();
      expect(store.claim, command).not.toHaveBeenCalled();
      if (command === "switch" || command === "region")
        expect(chest.state?.status).toBe("idle");
    }
  });

  it("提交前读取当前账号、地区和阶段，任何一项不匹配均取消", async () => {
    for (const type of ["phase", "account", "region", "throw"]) {
      const { client, store, chest, setup } = fixture();
      await setup();
      client.request.mockImplementation(async (path) => {
        if (type === "throw") throw Error("disconnected");
        if (path.endsWith("phase"))
          return type === "phase" ? "InProgress" : "None";
        if (path.endsWith("summoner"))
          return { puuid: type === "account" ? "another" : "example-player" };
        return { region: type === "region" ? "OTHER" : "TENCENT" };
      });
      await chest.command(enable);
      expect(chest.state?.status).toBe(
        type === "throw" ? "error" : "interrupted",
      );
      expect(store.claim).not.toHaveBeenCalled();
    }
  });

  it("旧账号的回执不能使新账号显示成功", async () => {
    const { state, store, chest, setup } = fixture();
    await setup();
    let finish!: (value: Claim) => void;
    store.claim.mockReturnValueOnce(
      new Promise<Claim>((done) => {
        finish = done;
      }),
    );
    const started = chest.command(enable);
    await settle();
    await expect(chest.command(disable)).rejects.toMatchObject({
      code: "CHEST_BUSY",
    });
    state.summoner!.puuid = "another";
    chest.update();
    await settle();
    finish({ status: "claimed", essence: 40 });
    await started;
    expect(chest.state?.status).toBe("idle");
    state.summoner!.puuid = "example-player";
    chest.update();
    await settle();
    expect(chest.state?.status).toBe("claimed");
    expect(store.claim).toHaveBeenCalledTimes(1);
  });
});
