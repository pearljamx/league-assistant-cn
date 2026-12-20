import type {
  Recognition,
  RecognitionSlot,
  AramggChampion,
  AugmentRanking,
} from "../../shared/types";
import {
  augmentGrades,
  gradeFromRank,
  type AugmentGrade,
} from "../../shared/augment-grade";
import { count } from "./format";

interface CardBadge {
  slot: RecognitionSlot;
  kind: "rated" | "unknown" | "nodata";
  name: string;
  grade: AugmentGrade | null;
  winRate: number | null;
  detail: string;
  order: number;
  best: boolean;
}

/** 悬浮窗与常驻小窗使用同一帧、同一英雄、同一来源，始终按画面左中右排列。 */
export function cardPresentation(
  frame: Recognition | null,
  championId: number | null | undefined,
  aramgg: AramggChampion | null,
  ranking: AugmentRanking | null,
): { badges: CardBadge[]; useAramgg: boolean } {
  const slots = frame?.slots ?? [];
  if (
    !championId ||
    slots.length !== 3 ||
    !frame ||
    (frame.championId && frame.championId !== championId) ||
    !["recognized", "uncertain", "scanning"].includes(frame.status)
  )
    return { badges: [], useAramgg: false };
  const scanning = frame.status === "scanning";
  const data = aramgg?.championId === championId ? aramgg : null;
  const rows = ranking?.championId === championId ? ranking : null;
  const ids = slots.map((slot) => slot.augmentId).filter((id) => id !== null);
  const matched = ids.filter((id) =>
    data?.augments.some((row) => row.id === id),
  ).length;
  const fallback = ids.filter((id) =>
    rows?.augments.some((row) => row.augment.id === id),
  ).length;
  // 优先腾讯推荐，若国服样本覆盖更多张卡则三张一起切换，避免因缺一条而丢掉所有评级。
  const useAramgg =
    Boolean(data) && (matched === ids.length || matched >= fallback);
  const hexGrades = useAramgg
    ? new Map<number, AugmentGrade>()
    : augmentGrades(rows?.augments ?? []);
  const list: CardBadge[] = slots.map((slot) => {
    const id = scanning ? null : slot.augmentId;
    if (!id)
      return {
        slot,
        kind: "unknown",
        name: scanning
          ? "识别中"
          : frame.waitingCatalog
            ? "等待词库"
            : "未识别",
        grade: null,
        winRate: null,
        detail: scanning
          ? "正在读取强化"
          : frame.waitingCatalog
            ? "联网后自动重试"
            : "按 F6 重试",
        order: 9999,
        best: false,
      };
    const ranked = data?.augments.find((item) => item.id === id);
    if (useAramgg && ranked) {
      const row = ranked;
      return {
        slot,
        kind: "rated",
        name: row.name,
        grade: gradeFromRank(row.rank, row.total),
        winRate: row.games !== null && row.games >= 255 ? row.winRate : null,
        detail:
          (row.tier === null ? "" : "T" + row.tier + " · ") +
          (row.rank ? `国服第 ${row.rank} 位` : "国服未排序"),
        order: row.rank ?? 9999,
        best: false,
      };
    }
    const row = useAramgg
      ? undefined
      : rows?.augments.find((item) => item.augment.id === id);
    if (row)
      return {
        slot,
        kind: "rated",
        name: row.augment.name,
        grade: hexGrades.get(id) ?? null,
        winRate: row.winRate,
        detail:
          row.games === null
            ? "暂无统计"
            : `${count(row.games)} 场${row.lowSample ? " · 低样本" : ""}`,
        order: row.smoothedWinRate === null ? 9999 : 1 - row.smoothedWinRate,
        best: false,
      };
    const name =
      rows?.catalog.find((item) => item.id === id)?.name ?? slot.name ?? "";
    return {
      slot,
      kind: "nodata",
      name,
      grade: null,
      winRate: null,
      detail: "暂无该强化数据",
      order: 9999,
      best: false,
    };
  });
  // 至少两张有评级且第一名唯一时标“推荐”。
  const rated = list.filter((badge) => badge.grade && badge.order < 9999);
  if (rated.length >= 2) {
    const top = Math.min(...rated.map((badge) => badge.order));
    const leaders = rated.filter((badge) => badge.order === top);
    if (leaders.length === 1) leaders[0].best = true;
  }
  return { badges: list, useAramgg };
}
