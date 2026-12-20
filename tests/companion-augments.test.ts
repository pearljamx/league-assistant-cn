import { expect, it } from "vitest";
import { companionAugments } from "../src/shared/companion-augments";
import { cardPresentation } from "../src/renderer/src/recognition-view";
import { idleRecognition } from "../src/main/recognition";
import { AramHexProvider } from "../src/main/providers/aramhex";
import type {
  AramggChampion,
  AugmentRanking,
  Recognition,
} from "../src/shared/types";

const aramgg = {
  championId: 142,
  augments: [5, 4, 3, 2, 1, 0].map((tier, i) => ({
    id: i + 1,
    tier,
    rank: i + 1,
    total: 6,
    rarity: "gold",
    name: "强化" + i,
    iconUrl: null,
    pickRate: null,
    games: i ? 300 : 254,
    winRate: 0.55,
  })),
} as AramggChampion;
const catalog = Array.from({ length: 21 }, (_, index) => ({
  id: index + 1,
  name: "目录" + index,
  rarity: "gold",
}));
const ranking = {
  championId: 142,
  catalog,
  augments: catalog.slice(0, 18).map((augment, index) => ({
    augment,
    winRate: 0.46,
    games: 1000,
    smoothedWinRate: 0.45 + 0.01 * index,
    lowSample: index === 1,
  })),
} as AugmentRanking;
const frame: Recognition = {
  ...idleRecognition(),
  championId: 142,
  status: "recognized",
  slots: [1, 2, 7].map((id, slot) => ({
    slot,
    augmentId: id,
    centerX: 0.3 + 0.2 * slot,
    width: 0.18,
    top: 0.2,
    bottom: 0.7,
    badgeY: 0.62,
  })),
};

it("不截断 T0–T5，目录只补缺项，样本和分级不跨来源补齐", () => {
  const rows = companionAugments(aramgg, ranking, {
    22: { name: "新增", rarity: "gold", iconUrl: null },
  });
  expect(rows).toHaveLength(22);
  expect(rows.slice(0, 6).map((r) => r.grade)).toEqual([
    "T0",
    "T1",
    "T2",
    "T3",
    "T4",
    "T5",
  ]);
  expect(rows.find((r) => r.id === 1)).toMatchObject({
    games: null,
    winRate: null,
    note: "样本不足",
  });
  expect(rows.find((r) => r.id === 7)).toMatchObject({
    grade: "—",
    games: null,
    winRate: null,
    note: "暂无统计",
  });
  expect(companionAugments(null, ranking)).toHaveLength(21);
  expect(
    companionAugments(null, ranking).find((r) => r.id === 2),
  ).toMatchObject({ grade: "—", note: "低样本" });
});

it("三卡共用覆盖更全的来源，部分数据仍能显示，换人或重扫不能保留旧结果", () => {
  const view = cardPresentation(frame, 142, aramgg, ranking);
  expect(view.useAramgg).toBe(false);
  expect(view.badges.map((b) => b.name)).toEqual(["目录0", "目录1", "目录6"]);
  const partial = cardPresentation(frame, 142, aramgg, null);
  expect(partial.useAramgg).toBe(true);
  expect(partial.badges.map((b) => b.kind)).toEqual([
    "rated",
    "rated",
    "nodata",
  ]);
  expect(partial.badges[0].winRate).toBeNull();
  expect(cardPresentation(frame, 22, aramgg, ranking).badges).toHaveLength(0);
  expect(
    cardPresentation(
      { ...frame, status: "scanning" },
      142,
      aramgg,
      ranking,
    ).badges.every((b) => !b.grade && b.name === "识别中" && !b.best),
  ).toBe(true);
});

it("已有本机名称时直接合并目录，不依赖统计联网，单个编号保留一个名字", async () => {
  const values: Record<string, unknown> = {
    "aramhex-manifest-v1": { seq: 8 },
    "aramhex:8:augments.json": {
      1: { name: "甲", rarity: "gold" },
      2: { name: "乙", rarity: "gold" },
    },
    "pjhex-v1:augments": {
      raw: {
        1: { name: "甲", rarity: "gold" },
        3: { name: "丙", rarity: "gold" },
      },
    },
  };
  const provider = new AramHexProvider({
    cache: async (key: string) => ({ data: values[key] }),
  } as any);
  expect((await provider.recognitionCatalog()).map((r) => r.id).sort()).toEqual(
    [1, 2, 3],
  );
});
