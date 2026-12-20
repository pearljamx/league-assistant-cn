<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref } from "vue";
import { CircleAlert, RefreshCw, X } from "@lucide/vue";
import { publicPuuid } from "../../../../shared/public-identity";
import type { Match, MatchPlayer } from "../../../../shared/types";
import { api, unwrap } from "../../api";
import { date, duration, matchMode } from "../../format";
import { champions, loadAugmentNames, openPlayer, state } from "../../store";
import ChampionIcon from "../ChampionIcon.vue";
import { vDialog } from "../dialog";
import MatchCard from "./MatchCard.vue";

const props = defineProps<{
  id: string;
  puuid: string;
  name: string;
  shared: boolean;
}>();
const emit = defineEmits<{ close: [] }>();
const detail = ref<Match | null>(null);
const error = ref("");
const player = computed(() =>
  detail.value?.players.find((p) => p.puuid === props.puuid),
);
let active = true;

async function load() {
  error.value = "";
  const owner = state.value.summoner?.puuid;
  try {
    const match = await unwrap(api.getMatch(props.id));
    if (!active) return;
    if (
      match.id !== props.id ||
      match.private ||
      !match.players.some((p) => p.puuid === props.puuid) ||
      (props.shared && !match.players.some((p) => p.puuid === owner))
    )
      throw new Error(
        "无法核对这场对局的玩家或比赛信息，请刷新实时对局后重试。",
      );
    detail.value = match;
    void loadAugmentNames();
  } catch (reason) {
    if (active)
      error.value = (reason as Error).message || "单局详情暂时不可用。";
  }
}
function viewPlayer(target: MatchPlayer) {
  const puuid = publicPuuid(target.puuid);
  if (!puuid || !active || !detail.value) return;
  emit("close");
  openPlayer({ puuid, name: target.name || "公开玩家", level: null });
}
onMounted(load);
onBeforeUnmount(() => {
  active = false;
});
</script>

<template>
  <Teleport to="body">
    <div class="modal-backdrop" @click.self="emit('close')">
      <section
        v-dialog
        class="modal live-match-dialog"
        role="dialog"
        aria-modal="true"
        aria-label="单局详情"
        @keydown.esc.stop="emit('close')"
      >
        <header class="match-heading">
          <ChampionIcon
            v-if="player"
            :champion="champions.get(player.championId)"
            :size="40"
          />
          <div class="match-title">
            <h2>
              <span>{{ name }}</span>
              <small>{{ shared ? "与你同局" : "近期战绩" }}</small>
            </h2>
            <p v-if="detail">
              {{ matchMode(detail) }} · {{ date(detail.date) }} ·
              {{ duration(detail.duration || null) }}
            </p>
            <p v-else>单局详情</p>
          </div>
          <span class="match-number">对局 #{{ id }}</span>
          <button
            type="button"
            aria-label="关闭单局详情"
            class="icon-button"
            @click="emit('close')"
          >
            <X :size="19" />
          </button>
        </header>
        <div v-if="detail" class="match-body">
          <MatchCard
            :match="detail"
            :puuid="puuid"
            :detail="detail"
            :loading="false"
            error=""
            expanded
            detail-only
            @view="viewPlayer"
          />
        </div>
        <div v-else-if="error" class="match-status" role="alert">
          <CircleAlert :size="22" />
          <p>{{ error }}</p>
          <button type="button" class="secondary" @click="load">
            <RefreshCw :size="14" />重新读取
          </button>
        </div>
        <div v-else class="match-status" role="status">正在读取单局详情…</div>
      </section>
    </div>
  </Teleport>
</template>

<style scoped>
.live-match-dialog {
  display: flex;
  flex-direction: column;
  width: min(100%, 996px);
  max-height: min(92vh, calc(100vh - 56px));
  overflow: hidden;
  padding: 0;
}
.match-heading {
  flex: none;
  display: flex;
  align-items: center;
  gap: 12px;
  padding: 16px 20px;
}
.match-title {
  flex: 1;
  min-width: 0;
}
.match-title h2 {
  display: flex;
  align-items: center;
  gap: 10px;
}
.match-title h2 span {
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}
.match-title small {
  flex: none;
  color: var(--accent);
  background: var(--accent-soft);
  padding: 2px 7px;
  border-radius: 6px;
  font-size: 11px;
  font-weight: 500;
}
.match-title p,
.match-number {
  color: var(--muted);
  font-size: 12px;
}
.match-body {
  overflow: auto;
  overscroll-behavior: contain;
  padding: 0 18px 18px;
  container: matches / inline-size;
}
.match-status {
  min-height: 168px;
  padding: 20px;
  display: flex;
  flex-direction: column;
  justify-content: center;
  align-items: center;
  gap: 12px;
  color: var(--secondary);
}
.match-status svg {
  color: var(--accent);
}
</style>
