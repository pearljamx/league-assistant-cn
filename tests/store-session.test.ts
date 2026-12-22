import { EventEmitter } from "node:events";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { BrowserWindow, screen, session } from "electron";
import { StoreSession, storeLoginPage } from "../src/main/store-session";

const events = vi.hoisted(() => ({
  windows: [] as any[],
  owner: null as null | { getBounds: () => Electron.Rectangle },
  area: { x: 0, y: 0, width: 1920, height: 1080 },
  partitions: new Map<string, any>(),
}));
vi.mock("electron", async () => {
  const { EventEmitter: Emitter } = await import("node:events");
  return {
    screen: {
      getPrimaryDisplay: vi.fn(() => ({ workArea: events.area })),
      getDisplayMatching: vi.fn(() => ({ workArea: events.area })),
    },
    BrowserWindow: class extends Emitter {
      static getFocusedWindow() {
        return events.owner;
      }
      getContentSize = vi.fn(() => [1127, 750]);
      webContents = Object.assign(new Emitter(), {
        setWindowOpenHandler: vi.fn(),
        isDestroyed: vi.fn(() => false),
        getURL: vi.fn(() => "https://lol.qq.com/main.shtml"),
        setZoomMode: vi.fn(),
        getZoomFactor: vi.fn(() => 1),
        setZoomFactor: vi.fn((zoom: number) => {
          this.webContents.getZoomFactor.mockReturnValue(zoom);
        }),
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
  events.owner = null;
  events.area = { x: 0, y: 0, width: 1920, height: 1080 };
  events.partitions.clear();
  vi.clearAllMocks();
});

describe("宝箱官网登录窗口", () => {
  it("只允许 HTTPS 官网和明确的登录站点，不把其他站点交给系统打开", () => {
    for (const url of [
      "https://lol.qq.com/main.shtml",
      "https://daoju.qq.com/lol/",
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
      "https://daoju.qq.com/lol/order.shtml",
      "https://daoju.qq.com.other.invalid/lol/",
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

  it("官网登录入口适配窄屏和窗口缩放，不缩小独立认证页面", async () => {
    events.area = { x: -1040, y: 100, width: 1040, height: 700 };
    events.owner = { getBounds: () => ({ ...events.area }) };
    const store = new StoreSession("app.png");
    const closed = store.login(first);
    const win = events.windows[0];
    const web = win.webContents;
    expect(screen.getDisplayMatching).toHaveBeenCalledWith(events.area);
    expect(win.config).toMatchObject(events.area);
    expect(win.config.title).toContain("右上角「登录」");
    expect(web.setZoomMode).toHaveBeenCalledWith("isolated");
    web.emit("dom-ready");
    expect(web.getZoomFactor()).toBeCloseTo(1127 / 1280);
    for (const width of [787, 1027, 1127, 1267, 1427, 2000]) {
      win.getContentSize.mockReturnValue([width, 600]);
      win.emit("resize");
      const zoom = web.getZoomFactor();
      expect(zoom).toBeLessThanOrEqual(1);
      expect((width - 20) / zoom).toBeGreaterThanOrEqual(1230);
      if (width >= 1280) expect(zoom).toBe(1);
    }
    win.getContentSize.mockReturnValue([787, 500]);
    win.emit("resize");
    expect(web.getZoomFactor()).toBeLessThan(1);
    web.getURL.mockReturnValue("https://xui.ptlogin2.qq.com/cgi-bin/xlogin");
    web.emit("dom-ready");
    expect(web.getZoomFactor()).toBe(1);
    web.getURL.mockReturnValue("https://lol.qq.com/main.shtml?from=home#top");
    web.emit("dom-ready");
    expect(web.getZoomFactor()).toBeLessThan(1);
    win.getContentSize.mockReturnValue([0, 0]);
    win.emit("resize");
    expect(web.getZoomFactor()).toBeCloseTo(787 / 1280);
    store.close();
    await closed;
  });

  it("道聚城只可打开英雄联盟首页，与官网复用选定的独立分区", async () => {
    const store = new StoreSession("app.png");
    const firstLogin = store.login(first);
    const account = events.windows[0].config.webPreferences.session;
    store.close();
    await firstLogin;
    const shopLogin = store.login(first, "shop");
    const win = events.windows[1];
    expect(win.loadURL).toHaveBeenCalledWith("https://daoju.qq.com/lol/");
    expect(win.config.title).toContain("立即登录");
    expect(win.config.webPreferences.session).toBe(account);
    win.webContents.getURL.mockReturnValue("https://daoju.qq.com/lol/");
    win.webContents.emit("dom-ready");
    expect(win.webContents.getZoomFactor()).toBeCloseTo(1127 / 1280);
    expect(win.config.webPreferences).not.toHaveProperty("preload");
    store.close();
    await shopLogin;
  });

  it("没有焦点窗口时在主屏居中，默认以完整尺寸显示官网", async () => {
    const store = new StoreSession("app.png");
    const closed = store.login(first);
    const win = events.windows[0];
    expect(screen.getPrimaryDisplay).toHaveBeenCalledOnce();
    expect(win.config).toMatchObject({
      x: 240,
      y: 110,
      width: 1440,
      height: 860,
    });
    win.getContentSize.mockReturnValue([1427, 800]);
    win.webContents.emit("dom-ready");
    expect(win.webContents.setZoomFactor).not.toHaveBeenCalled();
    store.close();
    await closed;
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
