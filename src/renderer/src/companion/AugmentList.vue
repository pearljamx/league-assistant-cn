<script setup lang="ts">
import { computed, reactive, ref, watch } from "vue";
import { Search } from "@lucide/vue";
import { percent } from "./useCompanion";
import type { CompanionAugment } from "../../../shared/companion-augments";

const props = defineProps<{ rows: CompanionAugment[]; useAramgg: boolean }>();
const search = ref(""),
  selected = ref("全部");
const failedIcons = reactive(new Set<string>());
const list = ref<HTMLElement>();
const filters = computed(() => [
  "全部",
  ...(props.useAramgg
    ? ["T0", "T1", "T2", "T3", "T4", "T5"]
    : ["S", "A", "B", "C", "D"]),
  "未分级",
]);
const countOf = (value: string) =>
  value === "全部"
    ? props.rows.length
    : props.rows.filter(
        (row) => (row.grade === "—" ? "未分级" : row.grade) === value,
      ).length;
const normalize = (text: string) =>
  text
    .normalize("NFKC")
    .replace(/[^\p{L}\p{N}]+/gu, "")
    .toLowerCase();
const visible = computed(() => {
  const query = normalize(search.value);
  const filter = selected.value === "未分级" ? "—" : selected.value;
  return props.rows.filter(
    (row) =>
      (filter === "全部" || filter === row.grade) &&
      (!query || normalize(row.name).includes(query)),
  );
});
watch([search, selected], () => list.value?.scrollTo(0, 0));
watch(
  () => props.useAramgg,
  () => {
    selected.value = "全部";
  },
);
</script>

<template>
  <div class="augment-tools">
    <slot />
    <label class="augment-search">
      <Search :size="12" />
      <input
        v-model="search"
        type="search"
        autocomplete="off"
        placeholder="搜索海克斯"
        aria-label="搜索海克斯"
      />
      <small aria-live="polite"
        >{{ visible.length
        }}<template v-if="visible.length !== rows.length"
          >/{{ rows.length }}</template
        ></small
      >
    </label>
  </div>
  <div class="grade-filters" role="group" aria-label="强化分级">
    <button
      v-for="value in filters"
      :key="value"
      :aria-pressed="selected === value"
      :title="value + ' · ' + countOf(value) + ' 项'"
      :disabled="!countOf(value)"
      @click="selected = value"
    >
      {{ value }}
    </button>
  </div>
  <div ref="list" class="augment-scroll">
    <div
      v-for="row in visible"
      :key="row.id"
      :class="['compact-augment', { 'aramgg-augment': useAramgg }]"
      :title="row.name"
    >
      <b
        :class="
          useAramgg
            ? ['tier-badge', row.grade.toLowerCase()]
            : ['grade', row.grade]
        "
        >{{ row.grade }}</b
      >
      <strong
        ><img
          v-if="row.iconUrl && !failedIcons.has(row.iconUrl)"
          @error="failedIcons.add(row.iconUrl)"
          :src="row.iconUrl"
          alt=""
          loading="lazy"
          class="mini-icon"
        /><i v-else :class="['augment-dot', row.rarity]"></i
        ><span>{{ row.name }}</span></strong
      >
      <span>{{ percent(row.winRate) }}</span>
      <small
        >{{ row.games !== null ? row.games + " 场" : ""
        }}{{ row.note && row.games !== null ? " · " : "" }}{{ row.note }}</small
      >
    </div>
    <p v-if="!visible.length" class="compact-empty">
      {{ rows.length ? "当前分级中没有匹配的海克斯" : "暂无强化统计" }}
    </p>
    <p v-else class="info-note">
      {{
        useAramgg
          ? "分级和顺序来自腾讯国服推荐，胜率取自 aramgg 全球样本，满 255 场才显示。"
          : "评级按本英雄强化的平滑胜率计算，低样本不定级。"
      }}目录中未收录本英雄统计的强化也会列出。
    </p>
  </div>
</template>

<style scoped>
.augment-tools,
.augment-search,
.grade-filters {
  display: flex;
  align-items: center;
  gap: 6px;
}
.augment-tools :deep(.info-source-switch) {
  flex-shrink: 0;
  margin: 0;
}
.augment-tools :deep(.info-source-switch button) {
  padding: 3px 7px;
}
.augment-search {
  min-width: 0;
  flex: 1;
  font-size: 11px;
  color: var(--muted);
  background: var(--control);
  border-radius: 7px;
  padding: 0 6px;
  height: 25px;
  gap: 4px;
}
.augment-search:focus-within {
  box-shadow: inset 0 0 0 1px var(--accent);
}
.augment-search input {
  width: 0;
  min-width: 0;
  flex: 1;
  color: var(--text);
  background: transparent;
  font: inherit;
  padding: 0;
  border: 0;
  outline: none;
}
.augment-search small {
  font-size: 10px;
  font-variant-numeric: tabular-nums;
}
.grade-filters {
  gap: 2px;
  margin: 7px 0 5px;
}
.grade-filters button {
  flex: 1;
  min-width: max-content;
  border-radius: 6px;
  padding: 4px;
  color: var(--secondary);
  font-size: 11px;
}
.grade-filters button:disabled {
  opacity: 0.45;
}
.grade-filters button[aria-pressed="true"] {
  background: var(--accent-soft);
  color: var(--accent);
  font-weight: 600;
}
.augment-scroll {
  min-height: 0;
  overflow: auto;
  flex: 1;
  padding-right: 4px;
  overscroll-behavior: contain;
}
.compact-augment strong span {
  white-space: normal;
  overflow-wrap: anywhere;
}
</style>
