import { createHash } from "node:crypto";
import { deflateRawSync } from "node:zlib";
import { describe, expect, it, vi } from "vitest";
import {
  ChestCatalog,
  isDailyChest,
} from "../src/main/providers/chest-catalog";

const now = Date.parse("2026-12-22T09:00:00+08:00");
const prefix = "var goods_data=";
const file =
  "https://act.daoju.qq.com/act/sysc_goodsfile_v2/202612/20261216/20261216095945/lol_v2/goodsfile/tblolGoods_zlib.json";
function row() {
  return {
    iGoodsId: 338943,
    iActionId: 22565,
    iCategoryId: 4,
    sGoodsName: "免费宝箱",
    sPriceInfo: {
      sPriceInfo: { sPayType: "free", iPrice: 0, iOrgPrice: 0, iVipPrice: 0 },
      sDqPriceInfo: [] as unknown[],
      sJbPriceInfo: [],
      sJb2PriceInfo: [],
    },
    sRushPriceInfo: [] as unknown[],
    iSingleBuyLimit: 1,
    sBuyLimitInfo: [
      { type: "action_goods_user_zone", limittype: "2", limitnum: "1" },
    ],
    goods_data: [
      {
        iPacketNum: 1,
        arrPackageInfo: [
          {
            iPackageId: "3164683",
            sPackageName: "10蓝色精粹",
            arrItemInfo: [{ iItemCount: "10", sItemName: "蓝色精萃" }],
          },
        ],
      },
    ],
    dtShowBeginTime: "2024-03-01 00:00:00",
    dtShowEndTime: "2030-01-01 23:59:59",
    dtBeginTime: "2025-03-01 00:00:00",
    dtEndTime: "2030-01-01 23:59:59",
  };
}
function fixture() {
  const raw = Buffer.from(
    JSON.stringify({ data: { list: { category: [row()] } } }),
  );
  const digest = createHash("md5").update(prefix).update(raw).digest("hex");
  const manifest = {
    result: "0",
    serverTime: String(Math.floor(Date.now() / 1000)),
    data: {
      sBizCode: "lol",
      iActionId: "22565",
      iStatus: "1",
      sfileMD5: digest,
      sfilePathZip: file,
    },
  };
  const archive = Buffer.from(
    prefix + JSON.stringify(deflateRawSync(raw).toString("base64")),
  );
  const read = vi.fn(async (url: string) => {
    if (url === file) return archive;
    expect(url).toMatch(
      /^https:\/\/apps\.game\.qq\.com\/daoju\/igw\/main\?_service=goods\.hs\.res&/,
    );
    return Buffer.from(JSON.stringify(manifest));
  });
  return { read, manifest, digest, archive, catalog: new ChestCatalog(read) };
}

describe("国服商城每日免费宝箱清单", () => {
  it("按北京时间核对在售和展示区间，同名、重号和多份记录均拒绝", () => {
    expect(isDailyChest({ a: [row()] }, now)).toBe(true);
    expect(
      isDailyChest({ a: [row()] }, Date.parse("2025-02-28T15:59:59Z")),
    ).toBe(false);
    expect(
      isDailyChest({ a: [row()] }, Date.parse("2025-02-28T16:00:00Z")),
    ).toBe(true);
    for (const data of [
      null,
      [],
      {},
      { a: "bad" },
      { a: [row(), row()] },
      { a: [row()], b: [{ sGoodsName: "免费宝箱" }] },
      { a: [row(), { iGoodsId: "338943" }] },
    ])
      expect(isDailyChest(data, now)).toBe(false);
  });

  it("任一价格、支付类型、限购、活动、奖励、时间或商品不匹配都停止", () => {
    const changes: Array<(item: ReturnType<typeof row>) => void> = [
      (s) => s.iActionId++,
      (s) => s.iCategoryId++,
      (s) => s.iGoodsId++,
      (s) => (s.sGoodsName += "升级"),
      (s) => (s.sPriceInfo.sPriceInfo.iPrice = 10),
      (s) => (s.sPriceInfo.sPriceInfo.iVipPrice = 600),
      (s) => (s.sPriceInfo.sPriceInfo.iOrgPrice = 5900),
      (s) => (s.sPriceInfo.sPriceInfo.sPayType = "rp"),
      (s) => {
        Object.assign(s.sPriceInfo.sPriceInfo, { iPrice: "0" });
      },
      (s) => {
        Reflect.deleteProperty(s.sPriceInfo.sPriceInfo, "iPrice");
      },
      (s) => s.sPriceInfo.sDqPriceInfo.push({ iPrice: 0 }),
      (s) => s.sRushPriceInfo.push(1),
      (s) => {
        Object.assign(s.sPriceInfo, { alternate: 1 });
      },
      (s) => s.iSingleBuyLimit++,
      (s) => (s.sBuyLimitInfo[0].type = "any"),
      (s) => (s.sBuyLimitInfo[0].limitnum = "2"),
      (s) => s.goods_data[0].iPacketNum++,
      (s) => (s.goods_data[0].arrPackageInfo[0].sPackageName = "点券"),
      (s) =>
        (s.goods_data[0].arrPackageInfo[0].arrItemInfo[0].sItemName = "钥匙"),
      (s) =>
        (s.goods_data[0].arrPackageInfo[0].arrItemInfo[0].iItemCount = "2"),
      (s) => (s.dtShowBeginTime = "2030-01-01 00:00:00"),
      (s) => (s.dtEndTime = "2026-01-01 00:00:00"),
    ];
    for (const mutate of changes) {
      const item = row();
      mutate(item);
      expect(isDailyChest({ a: [item] }, now), String(mutate)).toBe(false);
    }
  });

  it("相同版本只解压一次，但每次都重新查询版本，接口出错不能使用旧清单", async () => {
    const { catalog, read, manifest, digest } = fixture();
    manifest.data.sfilePathZip = file.replace("https:", "http:");
    expect(await catalog.verify()).toMatchObject({ version: digest });
    expect(await catalog.verify()).toMatchObject({ version: digest });
    expect(read).toHaveBeenCalledTimes(3);
    manifest.data.iStatus = "0";
    expect(await catalog.verify()).toBeNull();
    manifest.data.iStatus = "1";
    manifest.serverTime = "1234567890";
    expect(await catalog.verify()).toBeNull();
    expect(read).toHaveBeenCalledTimes(5);
  });

  it("清单与腾讯版本标识不符、不在固定目录或存在可执行内容时拒绝使用", async () => {
    const { catalog, manifest, read } = fixture();
    manifest.data.sfileMD5 = "0".repeat(32);
    expect(await catalog.verify()).toBeNull();
    for (const url of [
      file + "?other",
      file.replace(".qq.com", ".qq.com.example.com"),
      "http://localhost/list",
    ]) {
      manifest.data.sfilePathZip = url;
      expect(await catalog.verify()).toBeNull();
    }
    expect(read).toHaveBeenCalledTimes(5);
    manifest.data.sfilePathZip = file;
    read
      .mockResolvedValueOnce(Buffer.from(JSON.stringify(manifest)))
      .mockResolvedValueOnce(Buffer.from("throw new Error()"));
    expect(await catalog.verify()).toBeNull();
  });
});
