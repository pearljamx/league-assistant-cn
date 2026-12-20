import { EventEmitter } from "node:events";
import { afterEach, expect, it, vi } from "vitest";
import { RecognitionService } from "../src/main/recognition";
import { defaults } from "../src/main/storage";

function setup() {
  const settings = { ...defaults, autoRecognize: false };
  const client = Object.assign(new EventEmitter(), {
    state: {
      status: "connected",
      phase: "InProgress",
      mode: "hex",
      championId: 202,
      region: "TENCENT",
      summoner: { puuid: "account-a" },
    },
  });
  const catalog = [1, 2, 3, 4].map((id) => ({
    id,
    name: `强化${id}`,
    rarity: "gold",
  }));
  const data = {
    catalog: vi.fn(async () => catalog),
    recognitionCatalog: vi.fn(async () => catalog),
  };
  const service = new RecognitionService(
    client as any,
    { getSettings: () => settings } as any,
    data as any,
    "",
    "",
    false,
  );
  return { service, settings, client, data };
}
afterEach(() => {
  vi.useRealTimers();
});

it("投降观察能独立于海克斯工作，关闭开关及时清空且不继续轮询", async () => {
  vi.useFakeTimers();
  const { service, client, settings, data } = setup();
  client.state.mode = "rift";
  const request = vi.spyOn(service as any, "request").mockResolvedValue({
    requestId: 3,
    result: {
      status: "idle",
      cards: [],
      slots: [],
      gameWindow: { x: 0, y: 0, width: 1920, height: 1080 },
      surrender: { yes: 3, no: 1, own: "yes", left: 0.8, bottom: 0.69 },
    },
  });
  service.start();
  await vi.advanceTimersByTimeAsync(800);
  expect(data.catalog).not.toHaveBeenCalled();
  expect(request).toHaveBeenCalledWith(
    "scan",
    expect.objectContaining({
      detectCards: false,
      surrender: true,
      dictionary: [],
    }),
  );
  expect(service.state.surrender?.yes).toBe(3);
  settings.surrenderOverlay = false;
  service.settingsChanged();
  expect(service.state.surrender).toBeUndefined();
  await vi.advanceTimersByTimeAsync(1800);
  expect(request).toHaveBeenCalledTimes(1);
  service.stop();
});

it("自动轮询无卡时不闪窗，读条预热不截图，耗时接近轮询周期仍给出完整阅读间隔", async () => {
  vi.useFakeTimers();
  const { service, client, settings } = setup();
  settings.autoRecognize = true;
  client.state.phase = "GameStart";
  const request = vi
    .spyOn(service as any, "request")
    .mockResolvedValueOnce({ ready: true })
    .mockResolvedValueOnce({
      requestId: 1,
      result: {
        status: "idle",
        cards: [],
        gameWindow: { x: 0, y: 0, width: 1920, height: 1080 },
      },
    })
    .mockImplementation(async () => {
      await new Promise((resolve) => setTimeout(resolve, 740));
      return {
        requestId: 2,
        result: {
          status: "recognized",
          cards: [1, 2, 3].map((id) => ({ id, text: String(id) })),
        },
      };
    });
  const states: string[] = [];
  service.on("recognition", (frame) => states.push(frame.status));
  service.start();
  expect(request).toHaveBeenCalledWith("prepare");
  client.state.phase = "InProgress";
  client.emit("state");
  await vi.advanceTimersByTimeAsync(2250);
  expect(service.state.augmentIds).toEqual([1, 2, 3]);
  expect(states).not.toContain("scanning");
  await vi.advanceTimersByTimeAsync(650);
  expect(request).toHaveBeenCalledTimes(3);
  await vi.advanceTimersByTimeAsync(100);
  expect(request).toHaveBeenCalledTimes(4);
  service.stop();
  await vi.advanceTimersByTimeAsync(2000);
  expect(vi.getTimerCount()).toBe(0);
});

it("无本机词库时不中断本帧定位，后台目录返回后自动再次匹配", async () => {
  const { service, data } = setup();
  data.recognitionCatalog.mockResolvedValueOnce([]);
  const request = vi
    .spyOn(service as any, "request")
    .mockResolvedValue({
      requestId: 1,
      result: {
        status: "uncertain",
        waitingCatalog: true,
        slots: [],
        cards: [],
      },
    });
  await service.scan();
  expect(request).toHaveBeenNthCalledWith(
    1,
    "scan",
    expect.objectContaining({
      dictionary: [],
      context: expect.not.stringContaining("account-a"),
    }),
  );
  expect(service.state.waitingCatalog).toBe(true);
  await service.scan(false);
  expect(request).toHaveBeenNthCalledWith(
    2,
    "scan",
    expect.objectContaining({
      dictionary: expect.arrayContaining([{ id: 4, name: "强化4" }]),
    }),
  );
  service.stop();
});
it("完整名称目录允许比较当前英雄没有统计的强化", async () => {
  const { service } = setup();
  const manual = await service.manual([1, 2, 4]);
  expect(manual.augmentIds).toEqual([1, 2, 4]);
  expect(service.state.augmentIds).toEqual([]);
  await expect(service.manual([1, 1, 2])).rejects.toThrow();
  await expect(service.manual([1, 2, 999])).rejects.toThrow();
});
it("分组变化立即清除旧三选一结果", async () => {
  const { service, settings } = setup();
  service.start();
  vi.spyOn(service as any, "request").mockResolvedValue({
    requestId: 1,
    result: {
      status: "recognized",
      cards: [1, 2, 3].map((id) => ({ id, text: String(id) })),
    },
  });
  await service.scan();
  settings.band = "mid";
  service.settingsChanged();
  expect(service.state.status).toBe("idle");
  expect(service.state.augmentIds).toEqual([]);
  service.stop();
});
it("断开后迟到的识别结果不能恢复旧卡片", async () => {
  const { service, client } = setup();
  service.start();
  let complete!: (value: any) => void;
  vi.spyOn(service as any, "request").mockImplementation(
    () =>
      new Promise((resolve) => {
        complete = resolve;
      }),
  );
  const pending = service.scan();
  await Promise.resolve();
  client.state.status = "disconnected";
  client.emit("state");
  complete({
    requestId: 1,
    result: { status: "recognized", cards: [{ id: 1 }, { id: 2 }, { id: 3 }] },
  });
  await pending;
  expect(service.state.augmentIds).toEqual([]);
  expect(service.state.status).toBe("idle");
  service.stop();
});
it("F6 识别后即使未开自动扫描，也检查弹窗消失并清空结果", async () => {
  vi.useFakeTimers();
  const { service } = setup();
  service.start();
  vi.spyOn(service as any, "request")
    .mockResolvedValueOnce({
      requestId: 1,
      result: {
        status: "recognized",
        cards: [1, 2, 3].map((id) => ({ id, text: String(id) })),
      },
    })
    .mockResolvedValue({
      requestId: 1,
      result: { status: "idle", message: "等待弹窗", cards: [] },
    });
  await service.scan();
  await vi.advanceTimersByTimeAsync(950);
  expect(service.state.augmentIds).toEqual([]);
  expect(service.state.status).toBe("idle");
  service.stop();
});
it("手动比较不能替换已识别画面或打断自动识别", async () => {
  const { service } = setup();
  vi.spyOn(service as any, "request").mockResolvedValue({
    requestId: 1,
    result: {
      status: "recognized",
      cards: [1, 2, 3].map((id) => ({ id, text: String(id) })),
    },
  });
  await service.scan();
  const updates = vi.fn();
  service.on("recognition", updates);
  const manual = await service.manual([4, 2, 3]);
  expect(manual.augmentIds).toEqual([4, 2, 3]);
  expect(service.state.augmentIds).toEqual([1, 2, 3]);
  expect(updates).not.toHaveBeenCalled();
  service.stop();
});
it("英雄变化后迟到的手动请求不能发布结果", async () => {
  const { service, data, client } = setup();
  service.start();
  let complete!: (value: any) => void;
  data.catalog.mockImplementationOnce(
    () =>
      new Promise((resolve) => {
        complete = resolve;
      }),
  );
  const pending = service.manual([1, 2, 3]);
  client.state.championId = 22;
  client.emit("state");
  complete([1, 2, 3].map((id) => ({ id, name: String(id), rarity: "gold" })));
  await expect(pending).rejects.toThrow("英雄或统计分组已变化");
  expect(service.state.augmentIds).toEqual([]);
  service.stop();
});
it("手动重试恢复成功后取消旧退避，继续检查弹窗是否消失", async () => {
  vi.useFakeTimers();
  const { service } = setup();
  service.start();
  vi.spyOn(service as any, "request")
    .mockRejectedValueOnce(new Error("interrupted"))
    .mockResolvedValueOnce({
      requestId: 2,
      result: {
        status: "recognized",
        cards: [1, 2, 3].map((id) => ({ id, text: `强化${id}` })),
      },
    })
    .mockResolvedValueOnce({
      requestId: 3,
      result: { status: "idle", cards: [] },
    });
  await service.scan();
  await service.scan();
  expect(service.state.status).toBe("recognized");
  await vi.advanceTimersByTimeAsync(950);
  expect(service.state.status).toBe("idle");
  expect(service.state.augmentIds).toEqual([]);
  service.stop();
});
