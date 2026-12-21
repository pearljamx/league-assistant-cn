import { createHash } from "node:crypto";
import { inflateRaw } from "node:zlib";
import { promisify } from "node:util";
import { z } from "zod";
import { bytesRequest } from "../http";

// 国服客户端商城的公开目录，与通用 LCU 商城商品不同。只下载静态商品清单。
const manifestUrl =
  "https://apps.game.qq.com/daoju/igw/main?_service=goods.hs.res&_app_id=1006&_act_id=22565&_biz_code=lol&set=2";
const fileUrl =
  /^https?:\/\/act\.daoju\.qq\.com\/act\/sysc_goodsfile_v2\/\d{6}\/\d{8}\/\d{14}\/lol_v2\/goodsfile\/tblolGoods_zlib\.json$/;
const unpack = promisify(inflateRaw);
const info = z.object({
  result: z.literal("0"),
  serverTime: z.string().regex(/^\d{10}$/),
  data: z.object({
    sBizCode: z.literal("lol"),
    iActionId: z.literal("22565"),
    iStatus: z.literal("1"),
    sfilePathZip: z.string().regex(fileUrl),
    sfileMD5: z.string().regex(/^[\da-f]{32}$/i),
  }),
});

const empty = z.array(z.never()).length(0);
const time = z.string().regex(/^\d{4}-\d\d-\d\d \d\d:\d\d:\d\d$/);
const blueEssence = z
  .object({
    iPackageId: z.string().regex(/^\d+$/),
    sPackageName: z.string().regex(/^[1-9]\d{0,3}蓝色精[粹萃]$/),
    arrItemInfo: z.tuple([
      z.object({
        sItemName: z.literal("蓝色精萃"),
        iItemCount: z.string().regex(/^[1-9]\d{0,3}$/),
      }),
    ]),
  })
  .refine(
    (item) =>
      Number.parseInt(item.sPackageName, 10) ===
      Number(item.arrItemInfo[0].iItemCount),
  );
const chest = z.object({
  iGoodsId: z.literal(338943),
  iActionId: z.literal(22565),
  iCategoryId: z.literal(4),
  sGoodsName: z.literal("免费宝箱"),
  sPriceInfo: z
    .object({
      sPriceInfo: z
        .object({
          sPayType: z.literal("free"),
          iPrice: z.literal(0),
          iOrgPrice: z.literal(0),
          iVipPrice: z.literal(0),
        })
        .strict(),
      sDqPriceInfo: empty,
      sJbPriceInfo: empty,
      sJb2PriceInfo: empty,
    })
    .strict(),
  sRushPriceInfo: empty,
  iSingleBuyLimit: z.literal(1),
  sBuyLimitInfo: z.tuple([
    z.object({
      type: z.literal("action_goods_user_zone"),
      limittype: z.literal("2"),
      limitnum: z.literal("1"),
    }),
  ]),
  goods_data: z.tuple([
    z.object({
      iPacketNum: z.literal(1),
      arrPackageInfo: z.array(blueEssence).min(1),
    }),
  ]),
  dtShowBeginTime: time,
  dtShowEndTime: time,
  dtBeginTime: time,
  dtEndTime: time,
});

export function isDailyChest(list: unknown, now: number): boolean {
  if (!list || typeof list !== "object" || Array.isArray(list)) return false;
  const sections = Object.values(list);
  if (!sections.every(Array.isArray)) return false;
  const rows = sections
    .flat()
    .filter(
      (item) =>
        String(item?.iGoodsId) === "338943" || item?.sGoodsName === "免费宝箱",
    );
  if (rows.length !== 1) return false;
  const match = chest.safeParse(rows[0]);
  if (!match.success) return false;
  const at = (value: string) => Date.parse(value.replace(" ", "T") + "+08:00");
  const item = match.data;
  return (
    at(item.dtShowBeginTime) <= now &&
    at(item.dtBeginTime) <= now &&
    now <= at(item.dtShowEndTime) &&
    now <= at(item.dtEndTime)
  );
}

/** Check the current store version each time. Never execute downloaded JS or fall back to stale data. */
export class ChestCatalog {
  private verified?: { version: string; row: unknown };
  constructor(
    private read: (url: string) => Promise<Buffer> = (url) =>
      bytesRequest(url, { anonymous: true, timeout: 6500 }),
  ) {}

  async verify(): Promise<{ version: string; serverTime: number } | null> {
    const body = await this.read(manifestUrl);
    if (body.length > 16384) return null;
    const manifest = info.safeParse(JSON.parse(body.toString("utf8")));
    if (!manifest.success) return null;
    const serverTime = Number(manifest.data.serverTime) * 1000;
    if (Math.abs(serverTime - Date.now()) > 5 * 60_000) return null;
    const data = manifest.data.data;
    const url = data.sfilePathZip.replace(/^http:/, "https:");
    const version = url + ":" + data.sfileMD5;
    const proof = { version: data.sfileMD5, serverTime };
    if (this.verified?.version === version)
      return isDailyChest({ cached: [this.verified.row] }, serverTime)
        ? proof
        : null;
    const archive = await this.read(url);
    if (archive.length > 4 * 1024 * 1024) return null;
    const payload = archive.toString("utf8").trim();
    const prefix = "var goods_data=";
    if (!payload.startsWith(prefix)) return null;
    const compressed = JSON.parse(
      payload.slice(prefix.length).replace(/;$/, ""),
    );
    if (
      typeof compressed !== "string" ||
      !/^[A-Za-z0-9+/]+=*$/.test(compressed)
    )
      return null;
    const bytes = await unpack(Buffer.from(compressed, "base64"), {
      maxOutputLength: 20 * 1024 * 1024,
    });
    // 腾讯的版本标识对应未压缩的完整文件（包括变量名前缀），用于排除 CDN 版本错位。
    const digest = createHash("md5").update(prefix).update(bytes).digest("hex");
    if (digest !== data.sfileMD5.toLowerCase()) return null;
    const sections = JSON.parse(bytes.toString("utf8"))?.data?.list;
    if (!isDailyChest(sections, serverTime)) return null;
    const row = Object.values(sections)
      .flat()
      .find(
        (item) =>
          item &&
          typeof item === "object" &&
          "iGoodsId" in item &&
          item.iGoodsId === 338943,
      );
    this.verified = { version, row };
    return proof;
  }
}
