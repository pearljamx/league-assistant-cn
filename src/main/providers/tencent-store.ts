import { validChestArea, type ChestLoginSite } from "../../shared/free-chest";
import { ChestCatalog } from "./chest-catalog";

export interface StoreSessionApi {
  login(profile: string, site?: ChestLoginSite): Promise<void>;
  close(): void;
  forget(profile: string): Promise<void>;
  request(profile: string, url: string): Promise<unknown>;
}

export type Eligibility = "login" | "sold" | "ready" | "error";
export type Claim =
  | { status: "claimed"; essence: number }
  | { status: "pending" | "login" };

// Only the CN store's daily blue essence reward. No variable product, quantity or currency.
const endpoint = "https://apps.game.qq.com/daoju/igw/main";
const goods = "338943";
const action = "22565";
const packages = new Map([
  ["3164683", 10],
  ["3248864", 20],
  ["3248866", 40],
  ["3248867", 60],
  ["3248868", 80],
  ["3248869", 100],
  ["3248870", 200],
  ["3248872", 400],
  ["3248873", 600],
  ["3164684", 1000],
]);

const record = (value: unknown): value is Record<string, unknown> =>
  !!value && typeof value === "object" && !Array.isArray(value);
const zero = (value: unknown) => value === "0" || value === 0;
const expired = (value: unknown) =>
  value === "-9903" || value === -9903 || value === "-9925" || value === -9925;

export function eligibility(body: unknown): Eligibility {
  if (!record(body)) return "error";
  if (expired(body.ret) || expired(body.result)) return "login";
  if (
    !zero(body.result) ||
    ("ret" in body && !zero(body.ret)) ||
    !record(body.data)
  )
    return "error";
  const list = body.data.goods;
  if (!Array.isArray(list) || list.length !== 1 || !record(list[0]))
    return "error";
  const item = list[0];
  if (
    ["iGoodsId", "propid", "goodsId", "id"].some(
      (key) =>
        key in item && item[key] !== goods && item[key] !== Number(goods),
    ) ||
    ("sGoodsName" in item && item.sGoodsName !== "免费宝箱") ||
    ("sPayType" in item && item.sPayType !== "free") ||
    ["iPrice", "iVipPrice", "iOrgPrice", "price"].some(
      (key) => key in item && !zero(item[key]),
    )
  )
    return "error";
  if (zero(item.userLeft)) return "sold";
  return item.userLeft === 1 || item.userLeft === "1" ? "ready" : "error";
}

export function claimResult(body: unknown): Claim {
  const pending = { status: "pending" } as const;
  if (!record(body)) return pending;
  if (expired(body.ret)) return { status: "login" };
  if (
    !zero(body.ret) ||
    ("result" in body && !zero(body.result)) ||
    typeof body.msg !== "string" ||
    body.msg.length > 8192
  )
    return pending;
  try {
    const rows: unknown = JSON.parse(body.msg);
    if (!Array.isArray(rows) || rows.length !== 1 || !record(rows[0]))
      return pending;
    const ticket = rows[0].iPackageIdCnt;
    const id = typeof ticket === "string" && /^(\d+):1$/.exec(ticket)?.[1];
    const essence = id && packages.get(id);
    return essence ? { status: "claimed", essence } : pending;
  } catch {
    return pending;
  }
}

/** Isolated website sign-in. Never uses a League client token or another browser's session. */
export class TencentStore {
  constructor(
    private account: StoreSessionApi,
    private catalog: Pick<ChestCatalog, "verify"> = new ChestCatalog(),
  ) {}
  close() {
    this.account.close();
  }
  login(profile: string, site?: ChestLoginSite) {
    return this.account.login(profile, site);
  }
  forget(profile: string) {
    return this.account.forget(profile);
  }
  verify() {
    return this.catalog.verify();
  }

  async check(profile: string, area: number): Promise<Eligibility> {
    if (!validChestArea(area)) return "error";
    const query = new URLSearchParams({
      _service: "goods.hs.items",
      _app_id: "1006",
      _act_id: action,
      _biz_code: "lol",
      propid: goods,
      areaid: String(area),
      fields: "userLeft",
      set: "2",
    });
    return eligibility(
      await this.account.request(profile, endpoint + "?" + query),
    );
  }

  async claim(profile: string, area: number, version: string): Promise<Claim> {
    if (!validChestArea(area) || !/^[0-9a-f]{32}$/i.test(version))
      return { status: "pending" };
    // 8 是腾讯商城的免费领取类型。绝不降级为点券、精萃或其他支付方式。
    const query = new URLSearchParams({
      _service: "buy.plug.svr.sysc_ext",
      paytype: "8",
      iActionId: action,
      propid: goods,
      buyNum: "1",
      _app_id: "1006",
      _plug_id: "72007",
      _biz_code: "lol",
      areaid: String(area),
      appext: JSON.stringify({ sfileMD5: version, user_price: 0 }),
    });
    return claimResult(
      await this.account.request(profile, endpoint + "?" + query),
    );
  }
}
