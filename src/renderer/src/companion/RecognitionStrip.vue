<script setup lang="ts">
import { computed, onMounted, onUnmounted, shallowRef } from "vue";
import { ScanLine } from "@lucide/vue";
import type {
  AramggChampion,
  AugmentRanking,
  Recognition,
} from "../../../shared/types";
import { api } from "../api";
import { cardPresentation } from "../recognition-view";
import { companion, percent, settings, state } from "./useCompanion";

const props = defineProps<{
  aramgg: AramggChampion | null;
  ranking: AugmentRanking | null;
}>();
const frame = shallowRef<Recognition | null>(null);
let stop = () => {};
onMounted(() => {
  let received = false;
  stop = api.onRecognition((value) => {
    received = true;
    frame.value = value;
  });
  void api.getRecognition().then((result) => {
    if (!received && result.ok && result.data) frame.value = result.data;
  });
});
onUnmounted(() => stop());
const display = computed(() =>
  cardPresentation(
    frame.value,
    state.value.championId,
    props.aramgg,
    props.ranking,
  ),
);
const status = computed(() => {
  if (!state.value.championId) return "正在同步本局英雄";
  if (!companion.value.followingClient) return "回到当前英雄可查看三选一";
  if (frame.value?.status === "error" || frame.value?.status === "unavailable")
    return frame.value.message;
  if (!settings.value.autoRecognize && !display.value.badges.length)
    return "自动检测已关，按 F6 识别";
  if (frame.value?.status === "scanning") return "正在识别三选一…";
  if (frame.value?.waitingCatalog) return "已定位卡片，正在等待强化词库";
  if (display.value.badges.length)
    return display.value.useAramgg
      ? "本轮三选一 · aramgg"
      : "本轮三选一 · 国服 AramHex";
  return frame.value?.message || "等待三选一画面";
});
</script>
<template>
  <section class="live-strip" aria-label="三选一识别状态">
    <header>
      <ScanLine :size="13" />
      <span :title="status">{{ status }}</span>
      <small v-if="settings.overlay === false">悬浮窗已关</small>
      <small v-else>F6 重试</small>
    </header>
    <div
      v-if="display.badges.length && companion.followingClient"
      class="live-slots"
    >
      <div
        v-for="badge in display.badges"
        :key="badge.slot.slot"
        :class="{ recommended: badge.best }"
        :title="[badge.name, badge.detail].join(' · ')"
      >
        <strong>{{ badge.name || "暂无数据" }}</strong>
        <span v-if="badge.kind === 'rated'"
          ><b :class="['grade', badge.grade]">{{ badge.grade ?? "—" }}</b>
          {{ percent(badge.winRate) }}<em v-if="badge.best">荐</em></span
        >
        <span v-else>{{ badge.detail }}</span>
      </div>
    </div>
  </section>
</template>
<style scoped>
.live-strip {
  flex: none;
  margin: 0 12px 5px;
  border-radius: 8px;
  color: var(--secondary);
  font-size: 11px;
}
header {
  display: flex;
  align-items: center;
  gap: 5px;
  padding: 2px 0;
}
header svg {
  color: var(--accent);
  flex: none;
}
header span,
strong {
  overflow: hidden;
  white-space: nowrap;
  text-overflow: ellipsis;
}
header small {
  color: var(--muted);
  margin-left: auto;
  flex: none;
  font-size: 10px;
}
.live-slots {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 4px;
  margin-top: 3px;
}
.live-slots > div {
  background: var(--control);
  border-radius: 7px;
  padding: 4px 5px;
}
.live-slots .recommended {
  background: var(--accent-soft);
  box-shadow: inset 0 0 0 1px var(--accent-border);
}
.live-slots span {
  display: flex;
  align-items: center;
  gap: 3px;
  height: 18px;
  font-size: 10px;
}
.live-slots strong {
  display: block;
  font-weight: 550;
  color: var(--text);
}
.live-slots b {
  width: 15px;
  height: 15px;
}
.live-slots em {
  color: var(--accent);
  font-style: normal;
  font-weight: 650;
}
</style>
