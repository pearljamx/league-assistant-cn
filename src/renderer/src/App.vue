<script setup lang="ts">
import { computed, onMounted, onUnmounted, ref, watch } from "vue";
import { useAppearance } from "./useAppearance";
import { CircleAlert, X } from "@lucide/vue";
import { api } from "./api";
import {
  acceptState,
  acceptUpdate,
  page,
  refreshCatalog,
  settings,
  state,
  toast,
  type SettingsSection,
} from "./store";
import SideNav from "./components/shell/SideNav.vue";
import TitleBar from "./components/shell/TitleBar.vue";
import SettingsModal from "./components/SettingsModal.vue";
import SearchPane from "./components/SearchPane.vue";
import CloseConfirm from "./components/CloseConfirm.vue";
import BrandSplash from "./components/shell/BrandSplash.vue";
import HomeView from "./views/HomeView.vue";
import PlayerTabsView from "./views/PlayerTabsView.vue";
import LiveGameView from "./views/LiveGameView.vue";
import ChampionDataView from "./views/ChampionDataView.vue";
import AutomationView from "./views/AutomationView.vue";
import ToolkitView from "./views/ToolkitView.vue";

useAppearance(settings);
const settingsOpen = ref<SettingsSection | null>(null),
  searchOpen = ref(false),
  closeOpen = ref(false);
const narrowScreen = window.matchMedia("(max-width: 1199px)");
const narrow = ref(narrowScreen.matches);
const sidebarKey = "pearljam-hex:sidebar";
const sidebarPreference = ref<string | null>(null);
try {
  sidebarPreference.value = localStorage.getItem(sidebarKey);
} catch {
  /* 当前窗口仍可切换 */
}
const compact = computed(() =>
  sidebarPreference.value
    ? sidebarPreference.value === "compact"
    : narrow.value,
);
function toggleSidebar() {
  sidebarPreference.value = compact.value ? "expanded" : "compact";
  try {
    localStorage.setItem(sidebarKey, sidebarPreference.value);
  } catch {
    /* 无持久存储时保持本次选择 */
  }
}
const onResize = () => (narrow.value = narrowScreen.matches);
const body = ref<HTMLElement>();
const offsets = new Map<string, number>();
watch(page, (next, previous) => {
  if (!body.value) return;
  offsets.set(previous, body.value.scrollTop);
  requestAnimationFrame(() => {
    if (page.value === next) body.value?.scrollTo(0, offsets.get(next) || 0);
  });
});
let unsubscribe: (() => void)[] = [];
function shortcut(event: KeyboardEvent) {
  if (
    !(event.ctrlKey || event.metaKey) ||
    event.altKey ||
    event.isComposing ||
    document.querySelector('[role="dialog"]')
  )
    return;
  const key = event.key.toLowerCase();
  if (key === "k") searchOpen.value = true;
  else if (key === ",") settingsOpen.value = "general";
  else if (key === "b") toggleSidebar();
  else return;
  event.preventDefault();
}
onMounted(async () => {
  unsubscribe = [
    api.onState(acceptState),
    api.onSettings((value) => (settings.value = value)),
    api.onCloseRequest(() => (closeOpen.value = true)),
    api.onUpdate(acceptUpdate),
  ];
  window.addEventListener("keydown", shortcut);
  narrowScreen.addEventListener("change", onResize);
  const [currentState, currentSettings] = await Promise.all([
    api.getState(),
    api.getSettings(),
  ]);
  if (currentSettings.ok && currentSettings.data)
    settings.value = currentSettings.data;
  if (currentState.ok && currentState.data) acceptState(currentState.data);
  const update = await api.getUpdateState();
  if (update.ok && update.data) acceptUpdate(update.data);
  void refreshCatalog();
});
onUnmounted(() => {
  unsubscribe.forEach((stop) => stop());
  window.removeEventListener("keydown", shortcut);
  narrowScreen.removeEventListener("change", onResize);
});
</script>

<template>
  <div class="app-shell" :class="{ compact }">
    <SideNav @settings="settingsOpen = 'general'" />
    <div class="main-workspace">
      <TitleBar
        :compact="compact"
        @toggle-sidebar="toggleSidebar"
        @search="searchOpen = true"
      />
      <div v-if="state.status === 'error'" class="notice warning shell-notice">
        <CircleAlert :size="17" /><span>{{ state.message }}</span>
      </div>
      <main ref="body" class="page-body">
        <KeepAlive>
          <HomeView v-if="page === 'home'" @settings="settingsOpen = $event" />
          <PlayerTabsView v-else-if="page === 'history'" />
          <LiveGameView v-else-if="page === 'live'" />
          <ChampionDataView v-else-if="page === 'data'" />
          <AutomationView v-else-if="page === 'automation'" />
          <ToolkitView v-else-if="page === 'toolkit'" />
        </KeepAlive>
      </main>
    </div>
    <div v-if="toast" class="toast" role="status">
      <CircleAlert :size="16" />{{ toast
      }}<button aria-label="关闭提示" @click="toast = ''">
        <X :size="15" />
      </button>
    </div>
    <SettingsModal
      v-if="settingsOpen"
      :initial-section="settingsOpen"
      @close="settingsOpen = null"
    />
    <SearchPane v-if="searchOpen" @close="searchOpen = false" />
    <CloseConfirm v-if="closeOpen" @close="closeOpen = false" />
    <BrandSplash />
  </div>
</template>
