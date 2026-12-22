import { BrowserWindow, screen, session, type Session } from "electron";
import type { StoreSessionApi } from "./providers/tencent-store";
import type { ChestLoginSite } from "../shared/free-chest";

const loginPages = {
  league: "https://lol.qq.com/main.shtml",
  shop: "https://daoju.qq.com/lol/",
} satisfies Record<ChestLoginSite, string>;
const isLandingPage = (url: URL) =>
  Object.values(loginPages).includes(url.origin + url.pathname);
const loginHosts = new Set([
  "xui.ptlogin2.qq.com",
  "ssl.ptlogin2.qq.com",
  "ptlogin2.qq.com",
  "graph.qq.com",
  "connect.qq.com",
  "open.weixin.qq.com",
  "login.weixin.qq.com",
  "passport.qq.com",
  "iu.qq.com",
]);

export function storeLoginPage(raw: string) {
  try {
    const url = new URL(raw);
    return (
      url.protocol === "https:" &&
      !url.port &&
      !url.username &&
      !url.password &&
      (isLandingPage(url) || loginHosts.has(url.hostname))
    );
  } catch {
    return false;
  }
}

/** All credentials stay in a dedicated Chromium website session. No preload or cookie access. */
export class StoreSession implements StoreSessionApi {
  private window?: BrowserWindow;
  private initialized = new WeakSet<Session>();
  constructor(private icon: string) {}

  private account(profile: string) {
    if (!/^[0-9a-f]{64}$/.test(profile)) throw new Error("invalid profile");
    const isolated = session.fromPartition(
      "persist:pearljam-store-" + profile,
      { cache: false },
    );
    if (!this.initialized.has(isolated)) {
      isolated.setPermissionRequestHandler((_web, _permission, done) =>
        done(false),
      );
      isolated.setPermissionCheckHandler(() => false);
      isolated.on("will-download", (event) => event.preventDefault());
      this.initialized.add(isolated);
    }
    return isolated;
  }

  close() {
    if (this.window && !this.window.isDestroyed()) this.window.destroy();
    this.window = undefined;
  }

  async forget(profile: string) {
    this.close();
    const isolated = this.account(profile);
    await isolated.closeAllConnections();
    await isolated.clearData();
  }

  login(profile: string, site: ChestLoginSite = "league") {
    this.close();
    const owner = BrowserWindow.getFocusedWindow();
    const display = owner
      ? screen.getDisplayMatching(owner.getBounds())
      : screen.getPrimaryDisplay();
    const area = display.workArea;
    const width = Math.min(1440, area.width);
    const height = Math.min(860, area.height);
    const win = (this.window = new BrowserWindow({
      title:
        site === "shop"
          ? "英雄联盟道聚城 · 点左侧「立即登录」，成功后关闭此窗口检查宝箱资格"
          : "英雄联盟官网 · 点右上角「登录」，登录成功后关闭此窗口检查宝箱资格",
      icon: this.icon,
      width,
      height,
      x: area.x + Math.floor((area.width - width) / 2),
      y: area.y + Math.floor((area.height - height) / 2),
      minWidth: Math.min(800, width),
      minHeight: Math.min(540, height),
      backgroundColor: "#101921",
      autoHideMenuBar: true,
      webPreferences: {
        session: this.account(profile),
        sandbox: true,
        nodeIntegration: false,
        contextIsolation: true,
        webSecurity: true,
        devTools: false,
      },
    }));
    const contents = win.webContents;
    // 官网导航最窄 1230 CSS px，「登录」在最右边。预留滚动条和缩放取整空间。
    const fitHeader = () => {
      if (win.isDestroyed() || contents.isDestroyed()) return;
      const [contentWidth] = win.getContentSize();
      if (!contentWidth) return;
      const url = URL.parse(contents.getURL());
      const zoom =
        url && isLandingPage(url) ? Math.min(1, contentWidth / 1280) : 1;
      if (Math.abs(contents.getZoomFactor() - zoom) > 0.0001)
        contents.setZoomFactor(zoom);
    };
    contents.setZoomMode("isolated");
    contents.on("dom-ready", fitHeader);
    win.on("resize", fitHeader);
    win.on("page-title-updated", (event) => event.preventDefault());
    const guard = (event: { preventDefault(): void }, url: string) => {
      if (!storeLoginPage(url)) event.preventDefault();
    };
    contents.on("will-navigate", guard);
    contents.on("will-redirect", guard);
    contents.setWindowOpenHandler(({ url }) => {
      if (storeLoginPage(url)) void contents.loadURL(url).catch(() => {});
      return { action: "deny" };
    });
    return new Promise<void>((resolve, reject) => {
      win.once("closed", () => {
        if (this.window === win) this.window = undefined;
        resolve();
      });
      void win.loadURL(loginPages[site]).catch(() => {
        if (win.isDestroyed()) return;
        reject(new Error("website unavailable"));
        win.destroy();
      });
    });
  }

  async request(profile: string, raw: string): Promise<unknown> {
    const target = new URL(raw);
    if (
      this.window ||
      target.origin !== "https://apps.game.qq.com" ||
      target.pathname !== "/daoju/igw/main" ||
      target.username ||
      target.password
    )
      throw new Error("unexpected store request");
    const response = await this.account(profile).fetch(raw, {
      credentials: "include",
      redirect: "error",
      cache: "no-store",
      headers: { Accept: "application/json" },
      signal: AbortSignal.timeout(9000),
    });
    if (
      !response.ok ||
      !response.body ||
      Number(response.headers.get("content-length")) > 65536
    )
      throw new Error("store response unavailable");
    const reader = response.body.getReader();
    const chunks: Uint8Array[] = [];
    let size = 0;
    try {
      for (;;) {
        const part = await reader.read();
        if (part.done) break;
        size += part.value.length;
        if (size > 65536) throw new Error("store response too large");
        chunks.push(part.value);
      }
    } finally {
      await reader.cancel().catch(() => {});
    }
    return JSON.parse(Buffer.concat(chunks).toString("utf8"));
  }
}
