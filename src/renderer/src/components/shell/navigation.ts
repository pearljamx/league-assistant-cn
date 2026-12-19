import {
  ChartNoAxesCombined,
  CircleGauge,
  History,
  House,
  Swords,
  Wrench,
} from "@lucide/vue";
import type { PageId } from "../../store";

export const destinations = {
  home: { label: "首页", icon: House },
  history: { label: "战绩查询", icon: History },
  live: { label: "实时对局", icon: Swords },
  data: { label: "英雄数据", icon: ChartNoAxesCombined },
  automation: { label: "自动化", icon: CircleGauge },
  toolkit: { label: "工具集", icon: Wrench },
} satisfies Record<PageId, { label: string; icon: unknown }>;

export const sections = [
  { title: "游戏", pages: ["home", "history", "live", "data"] },
  { title: "辅助", pages: ["automation", "toolkit"] },
] as const;
