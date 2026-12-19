<script setup lang="ts">
import { nextTick, ref, watch } from "vue";
import { History, PanelLeft, Search, X } from "@lucide/vue";
import {
  activeTab,
  closePlayerTab,
  inGame,
  page,
  playerTabs,
  save,
  settings,
  state,
} from "../../store";
import { modeName, phaseNames } from "../../format";
import { destinations } from "./navigation";
import ToggleSwitch from "../ToggleSwitch.vue";

defineProps<{ compact: boolean }>();
defineEmits<{ search: []; toggleSidebar: [] }>();
const tabs = ref<HTMLElement>();
watch([activeTab, page], async () => {
  await nextTick();
  tabs.value
    ?.querySelector(".title-tab.active")
    ?.scrollIntoView({ block: "nearest", inline: "nearest" });
});
</script>
<template>
  <header class="title-bar">
    <button
      class="icon-button sidebar-toggle"
      aria-controls="sidebar"
      :aria-expanded="!compact"
      :aria-label="compact ? '展开侧栏' : '收起侧栏'"
      :title="(compact ? '展开侧栏' : '收起侧栏') + ' (Ctrl+B)'"
      @click="$emit('toggleSidebar')"
    >
      <PanelLeft :size="19" />
    </button>
    <div
      v-if="page === 'history'"
      ref="tabs"
      class="title-tabs"
      role="tablist"
      aria-label="玩家标签"
    >
      <button
        role="tab"
        :aria-selected="activeTab === 'self'"
        :class="['title-tab', { active: activeTab === 'self' }]"
        @click="activeTab = 'self'"
      >
        <History :size="15" />我的战绩
      </button>
      <div
        v-for="tab in playerTabs"
        :key="tab.puuid"
        :class="['title-tab', { active: activeTab === tab.puuid }]"
      >
        <button
          role="tab"
          class="title-tab-label"
          :aria-selected="activeTab === tab.puuid"
          :title="tab.name + '（中键关闭）'"
          @click="activeTab = tab.puuid"
          @mousedown.middle.prevent="closePlayerTab(tab.puuid)"
        >
          {{ tab.name.split("#")[0] || "公开玩家" }}
        </button>
        <button
          class="title-tab-close"
          :aria-label="'关闭标签 ' + tab.name"
          @click.stop="closePlayerTab(tab.puuid)"
        >
          <X :size="13" />
        </button>
      </div>
    </div>
    <h1 v-else class="title-left">{{ destinations[page].label }}</h1>
    <div class="title-controls">
      <span
        v-if="state.status === 'connected' && page !== 'home'"
        :class="['phase-badge', { live: inGame }]"
      >
        <span class="status-dot"></span
        >{{ phaseNames[state.phase] || state.phase }}
        <template v-if="inGame"> · {{ modeName(state.mode) }}</template>
      </span>
      <button
        class="title-search"
        aria-label="搜索召唤师"
        title="搜索召唤师（Ctrl+K）"
        @click="$emit('search')"
      >
        <Search :size="16" /><span>搜索召唤师</span><kbd>Ctrl K</kbd>
      </button>
      <div class="title-auto">
        自动接受
        <ToggleSwitch
          label="标题栏自动接受开关"
          :checked="settings.autoAccept"
          @change="save({ autoAccept: $event })"
        />
      </div>
    </div>
  </header>
</template>
