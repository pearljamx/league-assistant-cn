import type { AramggChampion, AugmentRanking } from "./types";
import { augmentGrades } from "./augment-grade";

export type AugmentDirectory = Record<
  number,
  {
    name: string;
    rarity: string;
    iconUrl: string | null;
  }
>;

export interface CompanionAugment {
  id: number;
  name: string;
  rarity: string;
  iconUrl: string | null;
  grade: string;
  games: number | null;
  winRate: number | null;
  note: string;
}

export const tierLabel = (tier: number | null) =>
  tier === null ? "—" : "T" + tier;

// 英雄榜单决定顺序和统计，目录只补名字与图标。没进榜单不代表 T5 或 0%。
export function companionAugments(
  aramgg: AramggChampion | null,
  ranking: AugmentRanking | null,
  directory: AugmentDirectory = {},
): CompanionAugment[] {
  const rows = new Map<number, CompanionAugment>();
  const names = new Map<number, AugmentDirectory[number]>();
  for (const item of ranking?.catalog ?? [])
    names.set(item.id, { name: item.name, rarity: item.rarity, iconUrl: null });
  if (aramgg) {
    for (const [id, item] of Object.entries(directory))
      names.set(Number(id), item);
    for (const item of [...aramgg.augments].sort(
      (a, b) =>
        (a.tier ?? 999) - (b.tier ?? 999) ||
        (a.rank ?? 9999) - (b.rank ?? 9999),
    )) {
      const enough = item.games !== null && item.games >= 255;
      rows.set(item.id, {
        id: item.id,
        name: item.name,
        rarity: item.rarity,
        iconUrl: item.iconUrl ?? names.get(item.id)?.iconUrl ?? null,
        grade: tierLabel(item.tier),
        games: enough ? item.games : null,
        winRate: enough ? item.winRate : null,
        note: enough ? "" : "样本不足",
      });
    }
  } else if (ranking) {
    const grades = augmentGrades(ranking.augments);
    for (const item of [...ranking.augments].sort(
      (a, b) => b.smoothedWinRate - a.smoothedWinRate,
    )) {
      const { id, name, rarity } = item.augment;
      rows.set(id, {
        id,
        name,
        rarity,
        iconUrl: null,
        grade: grades.get(id) ?? "—",
        winRate: item.winRate,
        games: item.games,
        note: item.lowSample ? "低样本" : "",
      });
    }
  }
  for (const [id, item] of [...names.entries()].sort((a, b) =>
    a[1].name.localeCompare(b[1].name, "zh-CN"),
  )) {
    if (!rows.has(id))
      rows.set(id, {
        id,
        ...item,
        grade: "—",
        games: null,
        winRate: null,
        note: "暂无统计",
      });
  }
  return [...rows.values()];
}
