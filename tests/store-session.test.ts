import { EventEmitter } from "node:events";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { BrowserWindow, session } from "electron";
import { StoreSession, storeLoginPage } from "../src/main/store-session";

const events = vi.hoisted(() => ({
  windows: [] as any[],
  partitions: new Map<string, any>(),
}));
vi.mock("electron", async () => {
  const { EventEmitter: Emitter } = await import("node:events");
  return {
    BrowserWindow: class extends Emitter {
      webContents = Object.assign(new Emitter(), {
        setWindowOpenHandler: vi.fn(),
        loadURL: vi.fn(async () => {}),
      });
      loadURL = vi.fn(async () => {});
      isDestroyed = vi.fn(() => false);
      destroy = vi.fn(() => this.emit("closed"));
      constructor(public config: unknown) {
        super();
        events.windows.push(this);
      }
    },
    session: {
      fromPartition: vi.fn((key: string) => {
        if (!events.partitions.has(key))
          events.partitions.set(
            key,
            Object.assign(new Emitter(), {
              setPermissionCheckHandler: vi.fn(),
              setPermissionRequestHandler: vi.fn(),
              clearData: vi.fn(),
              closeAllConnections: vi.fn(),
              fetch: vi.fn(async () => new Response('{"ret":"-9903"}')),
            }),
          );
        return events.partitions.get(key);
      }),
    },
  };
});

const first = "a".repeat(64),
  second = "b".repeat(64);
const check = "https://apps.game.qq.com/daoju/igw/main?_service=goods.hs.items";
beforeEach(() => {
  events.windows.length = 0;
  events.partitions.clear();
  vi.clearAllMocks();
});

describe("宝箱官网登录窗口", () => {
  it("只允许 HTTPS 官网和明确的登录站点，不把其他站点交给系统打开", () => {
    for (const url of [
      "https://lol.qq.com/main.shtml",
      "https://xui.ptlogin2.qq.com/cgi-bin/xlogin",
      "https://graph.qq.com/oauth2.0/show",
      "https://ssl.ptlogin2.qq.com/qrconnect",
    ])
      expect(storeLoginPage(url)).toBe(true);
    for (const url of [
      "http://lol.qq.com/main.shtml",
      "https://lol.qq.com@other.invalid/main.shtml",
      "https://xui.ptlogin2.qq.com.other.invalid/",
      "https://other.invalid@xui.ptlogin2.qq.com/",
      "https://lol.qq.com/act/mall",
      "https://graph.qq.com:9443/",
      "javascript:alert()",
      "file:///tmp/page",
    ])
      expect(storeLoginPage(url)).toBe(false);
  });

  it("使用独立会话，无 preload、Node 和权限授权，登录期间不允许商城请求", async () => {
    const store = new StoreSession("app.png");
    const waiting = store.login(first);
    const win = events.windows[0];
    expect(win).toBeInstanceOf(BrowserWindow);
    const profile = events.partitions.get("persist:pearljam-store-" + first);
    expect(win.config.webPreferences.session).toBe(profile);
    expect(win.config.webPreferences).toMatchObject({
      nodeIntegration: false,
      contextIsolation: true,
      sandbox: true,
      webSecurity: true,
      devTools: false,
    });
    expect(win.config.webPreferences).not.toHaveProperty("preload");
    expect(win.loadURL).toHaveBeenCalledWith("https://lol.qq.com/main.shtml");
    expect(profile.setPermissionCheckHandler.mock.calls[0][0]()).toBe(false);
    const permission = vi.fn();
    profile.setPermissionRequestHandler.mock.calls[0][0](
      {},
      "display-capture",
      permission,
    );
    expect(permission).toHaveBeenCalledWith(false);
    const cancel = vi.fn();
    for (const event of ["will-navigate", "will-redirect"])
      (win.webContents as EventEmitter).emit(
        event,
        { preventDefault: cancel },
        "https://other.invalid/",
      );
    profile.emit("will-download", { preventDefault: cancel });
    expect(cancel).toHaveBeenCalledTimes(3);
    const open = win.webContents.setWindowOpenHandler.mock.calls[0][0];
    expect(open({ url: "https://other.invalid" })).toEqual({ action: "deny" });
    expect(win.webContents.loadURL).not.toHaveBeenCalled();
    await expect(store.request(first, check)).rejects.toThrow();
    expect(profile.fetch).not.toHaveBeenCalled();
    store.close();
    await waiting;
    await expect(store.request(first, check)).resolves.toEqual({
      ret: "-9903",
    });
    expect(profile.fetch).toHaveBeenCalledWith(
      check,
      expect.objectContaining({
        credentials: "include",
        redirect: "error",
        cache: "no-store",
        headers: { Accept: "application/json" },
      }),
    );
    await store.request(second, check);
    expect(events.partitions.size).toBe(2);
    await store.forget(first);
    expect(profile.clearData).toHaveBeenCalledTimes(1);
    expect(
      events.partitions.get("persist:pearljam-store-" + second).clearData,
    ).not.toHaveBeenCalled();
  });

  it("不接受任意分区、其他主机、跳转或超过限制的响应", async () => {
    const store = new StoreSession("app.png");
    for (const url of [
      "http://apps.game.qq.com/daoju/igw/main",
      "https://example.org/daoju/igw/main",
      "https://a@apps.game.qq.com/daoju/igw/main",
      "https://apps.game.qq.com/anything-else",
    ])
      await expect(store.request(first, url)).rejects.toThrow();
    await expect(store.request("invalid", check)).rejects.toThrow();
    expect(session.fromPartition).not.toHaveBeenCalled();
    await store.request(first, check);
    const profile = events.partitions.values().next().value;
    for (const bad of [
      new Response("{}", { status: 302 }),
      new Response("{}", { status: 401 }),
      new Response("{}", { headers: { "content-length": "65537" } }),
      new Response(" ".repeat(65537) + "{}"),
      new Response("invalid"),
    ]) {
      profile.fetch.mockResolvedValueOnce(bad);
      await expect(store.request(first, check)).rejects.toThrow();
    }
  });
});
