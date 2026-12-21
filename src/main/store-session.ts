import { BrowserWindow, session, type Session } from "electron";
import type { StoreSessionApi } from "./providers/tencent-store";

const loginPage = "https://lol.qq.com/main.shtml";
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
      ((url.hostname === "lol.qq.com" && url.pathname === "/main.shtml") ||
        loginHosts.has(url.hostname))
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

  login(profile: string) {
    this.close();
    const win = (this.window = new BrowserWindow({
      title: "英雄联盟官网 · 登录后关闭此窗口以检查免费宝箱",
      icon: this.icon,
      width: 1140,
      height: 790,
      minWidth: 800,
      minHeight: 540,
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
      void win.loadURL(loginPage).catch(() => {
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
