import { describe, expect, it, vi } from "vitest";
import {
  claimResult,
  eligibility,
  TencentStore,
} from "../src/main/providers/tencent-store";
import { chestAreas, suggestedChestArea } from "../src/shared/free-chest";

const version = "1234567890abcdef".repeat(2);
const limit = (userLeft: unknown, patch = {}) => ({
  result: "0",
  data: { goods: [{ userLeft, ...patch }] },
});
const answer = (ticket: string) => ({
  ret: "0",
  msg: JSON.stringify([{ iPackageIdCnt: ticket }]),
});

describe("腾讯商城领取范围与回执", () => {
  it("仅为明确的用户剩余次数放行，非登录和拒绝单独展示", () => {
    expect(eligibility(limit("1"))).toBe("ready");
    expect(eligibility(limit(1, { iGoodsId: 338943, iPrice: 0 }))).toBe(
      "ready",
    );
    expect(eligibility(limit(0))).toBe("sold");
    expect(eligibility(limit("0"))).toBe("sold");
    expect(eligibility({ ret: "-9903" })).toBe("login");
    expect(eligibility({ result: -9925 })).toBe("login");
    for (const sample of [
      limit(null),
      limit("01"),
      limit(true),
      limit(2),
      limit(undefined),
      limit(-1),
      limit(1, { iGoodsId: 1 }),
      limit(1, { propid: "not-the-chest" }),
      limit(1, { sPayType: "rp" }),
      limit(1, { price: 10 }),
      limit(1, { sGoodsName: "升级宝箱" }),
      { ...limit(1), ret: -1 },
      { result: 0, data: { goods: [{ userLeft: 1 }, { userLeft: 1 }] } },
      null,
      [],
      {},
    ])
      expect(eligibility(sample)).toBe("error");
  });

  it("回执必须成功并含已知奖励，未知回执绝不宣称到账", () => {
    expect(claimResult(answer("3164683:1"))).toEqual({
      status: "claimed",
      essence: 10,
    });
    expect(claimResult(answer("3248866:1"))).toEqual({
      status: "claimed",
      essence: 40,
    });
    expect(claimResult(answer("3164684:1"))).toEqual({
      status: "claimed",
      essence: 1000,
    });
    expect(claimResult({ ret: -9903 })).toEqual({ status: "login" });
    for (const sample of [
      null,
      { ret: 0 },
      { ret: 0, msg: "领取成功" },
      answer("0000000:1"),
      answer("3248866:2"),
      { ...answer("3248866:1"), ret: "1" },
      { ...answer("3248866:1"), result: false },
      { ret: 0, msg: "[]" },
    ])
      expect(claimResult(sample).status).toBe("pending");
  });

  it("请求完全限定商品、免费类型、数量、目标大区，拒绝其他参数", async () => {
    const request = vi.fn(
      async (_profile: string, _url: string): Promise<unknown> =>
        answer("3164683:1"),
    );
    const service = new TencentStore({
      request,
      close: vi.fn(),
      login: vi.fn(),
      forget: vi.fn(),
    });
    for (const area of [-1, 0, 28, 200, 1.5, Infinity, 9999]) {
      expect(await service.check("fixture", area)).toBe("error");
      expect((await service.claim("fixture", area, version)).status).toBe(
        "pending",
      );
    }
    expect((await service.claim("fixture", 1, "invalid")).status).toBe(
      "pending",
    );
    expect(request).not.toHaveBeenCalled();
    request.mockResolvedValueOnce(limit(1));
    expect(await service.check("fixture", 1)).toBe("ready");
    expect((await service.claim("fixture", 1, version)).status).toBe("claimed");
    expect(request).toHaveBeenCalledTimes(2);
    const [check, claim] = request.mock.calls.map(([profile, raw]) => {
      expect(profile).toBe("fixture");
      const url = new URL(raw);
      expect(url.origin + url.pathname).toBe(
        "https://apps.game.qq.com/daoju/igw/main",
      );
      return Object.fromEntries(url.searchParams);
    });
    expect(check).toEqual({
      _service: "goods.hs.items",
      _app_id: "1006",
      _act_id: "22565",
      _biz_code: "lol",
      propid: "338943",
      areaid: "1",
      fields: "userLeft",
      set: "2",
    });
    expect(claim).toEqual({
      _service: "buy.plug.svr.sysc_ext",
      paytype: "8",
      iActionId: "22565",
      propid: "338943",
      buyNum: "1",
      _app_id: "1006",
      _plug_id: "72007",
      _biz_code: "lol",
      areaid: "1",
      appext: JSON.stringify({ sfileMD5: version, user_price: 0 }),
    });
  });

  it("合区平台不猜小区，所有可选区号唯一", () => {
    expect(suggestedChestArea("HN1")).toBe(1);
    expect(suggestedChestArea("HN10")).toBe(14);
    expect(suggestedChestArea("NJ100")).toBeNull();
    expect(new Set(chestAreas.map((a) => a[0])).size).toBe(chestAreas.length);
  });
});
