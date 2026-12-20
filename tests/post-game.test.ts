import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { Client } from "../src/main/client";
import { AppError } from "../src/main/errors";
import { CURRENT_SEQUENCE, HONOR_BALLOT } from "../src/main/post-game";
import { defaults, type Storage } from "../src/main/storage";
import type { Settings } from "../src/shared/types";

vi.mock("ws", async () => {
  const { EventEmitter } = await import("node:events");
  return {
    default: class extends EventEmitter {
      send() {}
      terminate() {}
    },
  };
});

const FINALIZE = "/lol-honor/v1/ballot";
const PLAY = "/lol-lobby/v2/play-again";
const SEARCH = "/lol-lobby/v2/lobby/matchmaking/search";
const PHASE = "/lol-gameflow/v1/gameflow-phase";
const empty = {
  gameId: 123,
  eligibleAllies: [{}],
  eligibleOpponents: [{}],
  votePool: { votes: 4 },
  honoredPlayers: [],
};
const fail = (status: number) =>
  new AppError("暂不可用", "HTTP_" + status, status);
const advance = (ms = 1) => vi.advanceTimersByTimeAsync(ms);

function setup(patch: Partial<Settings> = {}) {
  const settings = {
    ...defaults,
    autoPlayAgain: true,
    autoSkipHonor: false,
    ...patch,
  };
  const client = new Client({ getSettings: () => settings } as Storage);
  Object.assign(client.state, {
    status: "connected",
    region: "TENCENT",
    platform: "HN1",
    summoner: { puuid: "owner" },
  });
  const writes: { path: string; body?: unknown }[] = [];
  const responses = new Map<string, () => unknown>([
    [HONOR_BALLOT, () => empty],
    [PHASE, () => client.state.phase],
    [
      "/lol-lobby/v2/lobby",
      () => ({
        canStartActivity: true,
        gameConfig: { queueId: 2400, isCustom: false },
        localMember: { isLeader: true },
        members: [{}],
      }),
    ],
  ]);
  const request = vi.fn(
    async (path: string, method = "GET", body?: unknown) => {
      if (method !== "GET") writes.push({ path, body });
      return responses.get(path)?.();
    },
  );
  client.request = request as typeof client.request;
  return {
    client,
    settings,
    writes,
    request,
    responses,
    paths: () => writes.map((w) => w.path),
    phase: (phase: string) => (client as any).setPhase(phase),
    event: () => (client as any).postGame.update("ballot"),
    celebration: () => (client as any).postGame.update("celebration"),
  };
}
beforeEach(() => {
  vi.useFakeTimers();
});
afterEach(() => {
  vi.clearAllTimers();
  vi.useRealTimers();
});

describe("结算自动回房", () => {
  it("从游戏结束到大厅的真实事件格式，与投票页相同的九名候选人和四票，不选任何人", async () => {
    const { client, writes, responses } = setup();
    const connection = client as any;
    connection.credentials = { pid: 1, port: 50001, token: "test-only" };
    connection.connectSocket();
    const emit = (uri: string, data: unknown) =>
      connection.socket.emit(
        "message",
        Buffer.from(
          JSON.stringify([
            8,
            "OnJsonApiEvent",
            { uri, eventType: "Update", data },
          ]),
        ),
      );
    const ballot = {
      ...empty,
      eligibleAllies: Array(4).fill({}),
      eligibleOpponents: Array(5).fill({}),
    };
    responses.set(HONOR_BALLOT, () => ({ ...empty, gameId: 0 }));
    emit(PHASE, "InProgress");
    emit(HONOR_BALLOT, ballot);
    emit(PHASE, "WaitingForStats");
    await advance(30);
    emit(PHASE, "PreEndOfGame");
    await advance(30);
    expect(writes).toEqual([]);
    responses.set(HONOR_BALLOT, () => ballot);
    emit(HONOR_BALLOT, ballot);
    await advance(10);
    expect(writes).toEqual([
      { path: FINALIZE, body: undefined },
      { path: PLAY, body: undefined },
    ]);
    emit(PHASE, "EndOfGame");
    emit(PHASE, "Lobby");
    await advance(40_000);
    expect(client.state.phase).toBe("Lobby");
    expect(writes).toHaveLength(2);
    client.stop();
  });
  it("赞誉后出现任务庆祝页，仅在核对事件仍有效时关闭一次", async () => {
    const { phase, paths, responses, celebration } = setup();
    phase("PreEndOfGame");
    await advance();
    responses.set(CURRENT_SEQUENCE, () => ({ name: "other" }));
    celebration();
    await advance();
    expect(paths()).toEqual([FINALIZE, PLAY]);
    responses.set(CURRENT_SEQUENCE, () => ({ name: "missions-celebration" }));
    celebration();
    await advance();
    celebration();
    await advance(3_000);
    expect(paths()).toEqual([
      FINALIZE,
      PLAY,
      "/lol-pre-end-of-game/v1/complete/missions-celebration",
    ]);
  });
  it("仅跳过赞誉时不处理任务庆祝页", async () => {
    const { phase, paths, responses, celebration } = setup({
      autoPlayAgain: false,
      autoSkipHonor: true,
    });
    responses.set(CURRENT_SEQUENCE, () => ({ name: "missions-celebration" }));
    phase("PreEndOfGame");
    celebration();
    await advance(3_000);
    expect(paths()).toEqual([FINALIZE]);
  });
  it("只开回房就会结束新版空选票，立即回房，进入大厅才确认完成", async () => {
    const { client, phase, writes, event } = setup();
    phase("PreEndOfGame");
    await advance();
    expect(writes).toEqual([
      { path: FINALIZE, body: undefined },
      { path: PLAY, body: undefined },
    ]);
    expect(client.state.message).toBe("正在返回房间");
    event();
    phase("EndOfGame");
    client.updateAutomation();
    await advance(800);
    expect(writes).toHaveLength(2);
    phase("Lobby");
    await advance(5_000);
    expect(client.state.message).toBe("已回到房间");
    expect(writes).toHaveLength(2);
    phase("InProgress");
    phase("EndOfGame");
    await advance();
    expect(writes.map((x) => x.path)).toEqual([FINALIZE, PLAY, PLAY]);
  });
  it("回房请求被提前接受后仍停在结算页，核实阶段后补一次", async () => {
    const { phase, paths, client } = setup();
    phase("PreEndOfGame");
    await advance();
    phase("EndOfGame");
    await advance(1_500);
    expect(paths()).toEqual([FINALIZE, PLAY]);
    await advance(200);
    client.updateAutomation();
    await advance(30_000);
    expect(paths()).toEqual([FINALIZE, PLAY, PLAY]);
  });
  it("提前接受后实际已回大厅，延迟的事件不能导致补发", async () => {
    const { phase, paths, responses } = setup();
    phase("PreEndOfGame");
    await advance();
    phase("EndOfGame");
    responses.set(PHASE, () => "Lobby");
    await advance(5_000);
    expect(paths()).toEqual([FINALIZE, PLAY]);
    phase("Lobby");
    expect(vi.getTimerCount()).toBe(0);
  });
  it("只跳过时不回房，切到自动回房无需再投一次", async () => {
    const { settings, client, phase, paths } = setup({
      autoPlayAgain: false,
      autoSkipHonor: true,
    });
    phase("PreEndOfGame");
    await advance(2_000);
    expect(paths()).toEqual([FINALIZE]);
    settings.autoPlayAgain = true;
    client.updateAutomation();
    await advance();
    expect(paths()).toEqual([FINALIZE, PLAY]);
  });
  it("选票晚于阶段到达，接到通知立即再查，不等待下一轮慢轮询", async () => {
    const { phase, event, responses, paths } = setup();
    responses.set(HONOR_BALLOT, () => {
      throw fail(404);
    });
    phase("WaitingForStats");
    await advance(100);
    expect(paths()).toEqual([]);
    responses.set(HONOR_BALLOT, () => empty);
    event();
    event();
    await advance();
    expect(paths()).toEqual([FINALIZE, PLAY]);
  });
  it("没有推送时等到有效选票出现，回房暂未就绪时只重试回房", async () => {
    const { phase, paths, responses } = setup();
    let reads = 0,
      posts = 0;
    responses.set(HONOR_BALLOT, () => (++reads < 3 ? { gameId: 0 } : empty));
    responses.set(PLAY, () => {
      if (++posts === 1) throw fail(409);
      return posts >= 3;
    });
    phase("PreEndOfGame");
    await advance(490);
    expect(paths()).toEqual([]);
    await advance(6000);
    expect(paths()).toEqual([FINALIZE, PLAY, PLAY, PLAY]);
  });
  it("如已手动选人，等待本人确认后在结算阶段回房", async () => {
    const { phase, paths, responses } = setup();
    responses.set(HONOR_BALLOT, () => ({
      ...empty,
      honoredPlayers: [{ recipientPuuid: "picked" }],
    }));
    phase("PreEndOfGame");
    await advance(4_000);
    expect(paths()).toEqual([]);
    phase("EndOfGame");
    await advance();
    expect(paths()).toEqual([PLAY]);
  });
  it.each(["PreEndOfGame", "WaitingForStats"])(
    "没有投票且停在 %s 也能尝试回房",
    async (stage) => {
      const { phase, responses, paths } = setup();
      responses.set(HONOR_BALLOT, () => {
        throw fail(404);
      });
      phase(stage);
      await advance(9_000);
      expect(paths()).toEqual([PLAY]);
      phase("Lobby");
      expect(vi.getTimerCount()).toBe(0);
    },
  );
  it("跳过失败后复核最新选票，不能把玩家后来的选择一并提交", async () => {
    const { phase, responses, paths } = setup();
    responses.set(FINALIZE, () => {
      responses.set(HONOR_BALLOT, () => ({ ...empty, honoredPlayers: [{}] }));
      throw fail(409);
    });
    phase("PreEndOfGame");
    await advance(5_000);
    expect(paths()).toEqual([FINALIZE]);
  });
  it("遇到权限错误不更换点赞接口或重放", async () => {
    const { phase, responses, paths, event } = setup();
    responses.set(FINALIZE, () => {
      throw fail(403);
    });
    phase("PreEndOfGame");
    await advance();
    event();
    await advance(30_000);
    expect(paths()).toEqual([FINALIZE]);
  });
  it("回房重试次数有限，普通轮询不会重新计数", async () => {
    const { client, phase, responses, paths } = setup();
    responses.set(PLAY, () => {
      throw fail(503);
    });
    phase("EndOfGame");
    await advance(30_000);
    client.updateAutomation();
    await advance(30_000);
    expect(paths()).toEqual(Array(5).fill(PLAY));
    expect(client.state.message).toMatch(/手动返回/);
    expect(vi.getTimerCount()).toBe(0);
  });
  it.each([
    "Lobby",
    "InProgress",
    "Reconnect",
    "GameStart",
    "ReadyCheck",
    "ChampSelect",
    "None",
  ])("处于 %s 不跳过赞誉也不回房", async (stage) => {
    const { phase, event, paths } = setup();
    phase(stage);
    event();
    await advance(20_000);
    expect(paths()).toEqual([]);
  });
  it.each(["账号", "大区", "离开结算", "关闭", "断线", "停止"])(
    "选票读取期间发生%s变更则取消在途操作",
    async (action) => {
      const { client, settings, phase, paths, responses } = setup();
      responses.set(
        HONOR_BALLOT,
        () => new Promise((resolve) => setTimeout(() => resolve(empty), 100)),
      );
      phase("PreEndOfGame");
      await advance();
      if (action === "账号") client.state.summoner!.puuid = "other";
      if (action === "大区") client.state.platform = "NJ100";
      if (action === "离开结算") phase("Lobby");
      if (action === "关闭") {
        settings.autoPlayAgain = false;
        client.updateAutomation();
      }
      if (action === "断线") client.state.status = "disconnected";
      if (action === "停止") client.stop();
      await advance(10_000);
      expect(paths()).toEqual([]);
    },
  );
  it("空票提交期间进入结算，等旧操作结束再回房且只回一次", async () => {
    const { phase, paths, responses } = setup();
    responses.set(
      FINALIZE,
      () => new Promise<void>((resolve) => setTimeout(resolve, 100)),
    );
    phase("PreEndOfGame");
    await advance();
    phase("EndOfGame");
    await advance();
    expect(paths()).toEqual([FINALIZE]);
    await advance(3000);
    expect(paths()).toEqual([FINALIZE, PLAY]);
  });
  it("客户端先行回到大厅、事件尚未到达时不再写入", async () => {
    const { phase, responses, paths } = setup();
    responses.set(PHASE, () => "Lobby");
    phase("EndOfGame");
    await advance(6000);
    expect(paths()).toEqual([]);
  });
  it("开启自动匹配时仍等房间就绪和单独倒计时", async () => {
    const { phase, paths } = setup({ autoMatch: true, autoMatchDelayMs: 3000 });
    phase("PreEndOfGame");
    await advance(5_000);
    expect(paths()).toEqual([FINALIZE, PLAY]);
    phase("Lobby");
    await advance(2900);
    expect(paths()).toEqual([FINALIZE, PLAY]);
    await advance(10_000);
    expect(paths()).toEqual([FINALIZE, PLAY, SEARCH]);
  });
});
