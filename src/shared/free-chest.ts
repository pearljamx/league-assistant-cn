/** 腾讯商城按原始小区限领。合区后的平台编号不能用作商城 areaid。 */
export const chestAreas = [
  [1, "艾欧尼亚"],
  [2, "比尔吉沃特"],
  [3, "祖安"],
  [4, "诺克萨斯"],
  [5, "班德尔城"],
  [6, "德玛西亚"],
  [7, "皮尔特沃夫"],
  [8, "战争学院"],
  [9, "弗雷尔卓德"],
  [10, "巨神峰"],
  [11, "雷瑟守备"],
  [12, "无畏先锋"],
  [13, "裁决之地"],
  [14, "黑色玫瑰"],
  [15, "暗影岛"],
  [16, "恕瑞玛"],
  [17, "钢铁烈阳"],
  [18, "水晶之痕"],
  [19, "均衡教派"],
  [20, "扭曲丛林"],
  [21, "教育网专区"],
  [22, "影流"],
  [23, "守望之海"],
  [24, "征服之海"],
  [25, "卡拉曼达"],
  [26, "巨龙之巢"],
  [27, "皮城警备"],
  [30, "男爵领域"],
  [31, "峡谷之巅"],
] as const;
export const validChestArea = (area: number) =>
  chestAreas.some(([id]) => id === area);

export function suggestedChestArea(platform: string | null) {
  if (platform === "HN1") return 1;
  if (platform === "HN10") return 14;
  if (platform === "BGP2") return 31;
  return null;
}

export type ChestLoginSite = "league" | "shop";
export type ChestCommand =
  | { action: "login"; area: number; site?: ChestLoginSite }
  | { action: "check" }
  | { action: "enable"; enabled: boolean }
  | { action: "refresh" }
  | { action: "unlink" };

export type ChestState = {
  view: number;
  status:
    | "idle"
    | "opening"
    | "login"
    | "linked"
    | "checking"
    | "ready"
    | "submitting"
    | "claimed"
    | "sold"
    | "pending"
    | "catalog"
    | "error"
    | "interrupted";
  area: number | null;
  enabled: boolean;
  essence?: number;
};
