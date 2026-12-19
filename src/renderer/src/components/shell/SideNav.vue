<script setup lang="ts">
import { computed } from "vue";
import {
  CircleUserRound,
  PanelsTopLeft,
  Settings,
  ChevronRight,
} from "@lucide/vue";
import { api } from "../../api";
import BrandMark from "../BrandMark.vue";
import {
  connectionLabel,
  inGame,
  notify,
  openPlayer,
  page,
  settings,
  state,
  summonerTarget,
  updateState,
} from "../../store";
import { destinations, sections } from "./navigation";

defineEmits<{ settings: [] }>();
const name = computed(() => state.value.summoner?.gameName || "未连接");
const accountTitle = computed(() => {
  const player = state.value.summoner;
  return player
    ? player.gameName +
        (player.tagLine ? "#" + player.tagLine : "") +
        " · " +
        connectionLabel.value
    : connectionLabel.value;
});
function myProfile() {
  if (state.value.summoner) openPlayer(summonerTarget(state.value.summoner));
}
async function openCompanions() {
  const result = await api.companionWindow("show");
  if (!result.ok) notify(result.error || "无法打开客户端小窗");
}
</script>
<template>
  <aside class="side-nav" id="sidebar">
    <div class="side-brand" title="PEARLJAM HEX">
      <BrandMark :size="39" />
      <div>
        <strong>PEARLJAM <b>HEX</b></strong
        ><small>英雄联盟助手</small>
      </div>
    </div>
    <nav aria-label="主导航">
      <section v-for="group in sections" :key="group.title" class="nav-section">
        <h2>{{ group.title }}</h2>
        <button
          v-for="id in group.pages"
          :key="id"
          :class="['nav-item', { active: page === id }]"
          :aria-label="destinations[id].label"
          :aria-current="page === id ? 'page' : undefined"
          :title="destinations[id].label"
          @click="page = id"
        >
          <component :is="destinations[id].icon" :size="19" />
          <span>{{ destinations[id].label }}</span>
          <i
            v-if="
              (id === 'live' && inGame) ||
              (id === 'automation' && settings.autoAccept)
            "
            class="nav-dot"
          ></i>
        </button>
      </section>
      <button
        class="nav-item"
        aria-label="打开客户端小窗"
        title="打开客户端小窗"
        @click="openCompanions"
      >
        <PanelsTopLeft :size="19" /><span>客户端小窗</span>
      </button>
    </nav>
    <div class="side-bottom">
      <button
        class="nav-item"
        aria-label="设置"
        title="设置 (Ctrl+,)"
        @click="$emit('settings')"
      >
        <Settings :size="19" /><span>设置</span>
        <i
          v-if="['available', 'ready'].includes(updateState?.status ?? '')"
          class="nav-dot"
        ></i>
      </button>
      <button
        class="side-profile"
        :disabled="!state.summoner"
        :title="accountTitle"
        :aria-label="accountTitle"
        @click="myProfile"
      >
        <span :class="['side-avatar', state.status]">
          <template v-if="state.summoner">{{ name.slice(0, 1) }}</template>
          <CircleUserRound v-else :size="26" :stroke-width="1.65" />
        </span>
        <span class="profile-copy">
          <strong>{{ state.summoner ? name : "国服客户端" }}</strong>
          <small role="status">{{
            state.summoner
              ? (state.platform || "国服") + " · Lv." + state.summoner.level
              : connectionLabel
          }}</small>
        </span>
        <ChevronRight v-if="state.summoner" :size="15" />
      </button>
    </div>
  </aside>
</template>
