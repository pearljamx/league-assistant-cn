<script setup lang="ts">
import { computed } from "vue";
import {
  ArrowRight,
  ChevronRight,
  CircleCheck,
  Gift,
  LayoutPanelLeft,
  PanelsTopLeft,
  ScanLine,
  Tags,
  Undo2,
  WandSparkles,
  SlidersHorizontal,
} from "@lucide/vue";
import ToggleSwitch from "../components/ToggleSwitch.vue";
import { modeName, phaseNames } from "../format";
import {
  connectionLabel,
  inGame,
  openPlayer,
  page,
  save,
  settings,
  state,
  summonerTarget,
  type SettingsSection,
} from "../store";

const emit = defineEmits<{ settings: [section: SettingsSection] }>();
const online = computed(() => state.value.status === "connected");
const headline = computed(() =>
  online.value
    ? phaseNames[state.value.phase] || state.value.phase
    : connectionLabel.value,
);
const detail = computed(() => {
  const s = state.value;
  if (!online.value) {
    if (!window.assistant) return "浏览器预览 · 请使用桌面版连接国服客户端。";
    if (s.status === "error")
      return "请检查客户端登录状态，助手将自动重试连接。";
    return "通过 WeGame 登录英雄联盟后，助手会自动连接。";
  }
  const mode =
    s.queueName || (s.queueId || inGame.value ? modeName(s.mode) : "");
  return (
    [
      s.summoner?.gameName,
      mode,
      s.lobby?.members ? s.lobby.members + " 人组队" : "",
    ]
      .filter(Boolean)
      .join(" · ") || "等待客户端同步召唤师资料。"
  );
});
const action = computed(() =>
  inGame.value
    ? "查看实时对局"
    : online.value && state.value.summoner
      ? "查看我的战绩"
      : "浏览英雄数据",
);
function openPrimary() {
  if (inGame.value) page.value = "live";
  else if (online.value && state.value.summoner)
    openPlayer(summonerTarget(state.value.summoner));
  else page.value = "data";
}
const controls = computed(
  () =>
    [
      {
        key: "autoAccept",
        icon: CircleCheck,
        color: "blue",
        name: "自动接受对局",
        detail:
          "出现提示后延迟 " + settings.value.acceptDelayMs / 1000 + " 秒接受",
      },
      {
        key: "autoRecognize",
        icon: ScanLine,
        color: "purple",
        name: "海克斯自动识别",
        detail: "检测三选一，也可按 F6 手动识别",
      },
      {
        key: "autoPlayAgain",
        icon: Undo2,
        color: "green",
        name: "结算后自动回房",
        detail: "跳过赞誉，直接返回原房间",
      },
      {
        key: "overlay",
        icon: LayoutPanelLeft,
        color: "orange",
        name: "游戏内悬浮窗",
        detail: "在强化卡片上显示评级与胜率",
      },
    ] as const,
);
const links = [
  {
    section: "windows",
    icon: PanelsTopLeft,
    color: "blue",
    title: "小窗设置",
    detail: "显示与自动贴靠",
  },
  {
    section: "players",
    icon: Tags,
    color: "pink",
    title: "玩家标记",
    detail: "查看本地备注与标签",
  },
  {
    section: "data",
    icon: SlidersHorizontal,
    color: "indigo",
    title: "数据与隐私",
    detail: "来源与本地存储",
  },
] as const;
</script>

<template>
  <div class="home-view">
    <section class="summit">
      <div class="summit-copy">
        <span class="client-caption"
          ><i :class="['status-dot', state.status]"></i
          >{{
            online
              ? (state.platform || "国服") + " · 已连接"
              : "英雄联盟 · 国服"
          }}</span
        >
        <h2 role="status">{{ headline }}</h2>
        <p :title="detail">{{ detail }}</p>
        <div class="summit-actions">
          <button class="button primary" @click="openPrimary">
            {{ action }}<ArrowRight :size="16" />
          </button>
          <button
            v-if="online && state.summoner"
            class="button glass"
            @click="page = 'data'"
          >
            <WandSparkles :size="16" />英雄攻略
          </button>
          <button
            v-else
            class="button glass"
            @click="emit('settings', 'recognition')"
          >
            <ScanLine :size="16" />识别设置
          </button>
        </div>
      </div>
    </section>

    <section aria-labelledby="quick-controls">
      <div class="home-heading">
        <h2 id="quick-controls">快捷控制</h2>
        <button
          v-if="state.freeChest"
          class="text-button chest-shortcut"
          @click="page = 'automation'"
        >
          <Gift :size="15" />{{
            state.freeChest.status === "claimed"
              ? "已领 " + state.freeChest.essence + " 蓝色精萃"
              : "每日宝箱"
          }}
        </button>
        <button class="text-button" @click="page = 'automation'">
          自动化设置<ChevronRight :size="15" />
        </button>
      </div>
      <div class="home-controls panel">
        <div class="home-control" v-for="item in controls" :key="item.key">
          <span :class="['icon-tile', item.color]"
            ><component :is="item.icon" :size="21"
          /></span>
          <div>
            <strong>{{ item.name }}</strong>
            <p>{{ item.detail }}</p>
          </div>
          <ToggleSwitch
            :checked="!!settings[item.key]"
            :label="item.name"
            @change="save({ [item.key]: $event })"
          />
        </div>
      </div>
    </section>

    <section aria-labelledby="quick-settings">
      <div class="home-heading">
        <h2 id="quick-settings">常用设置</h2>
        <button class="text-button" @click="emit('settings', 'general')">
          全部设置<ChevronRight :size="15" />
        </button>
      </div>
      <div class="home-links">
        <button
          class="panel home-link"
          v-for="link in links"
          :key="link.section"
          @click="emit('settings', link.section)"
        >
          <span :class="['shortcut-icon', link.color]"
            ><component :is="link.icon" :size="23"
          /></span>
          <span
            ><strong>{{ link.title }}</strong
            ><small>{{ link.detail }}</small></span
          >
          <ChevronRight :size="17" />
        </button>
      </div>
    </section>
  </div>
</template>

<style scoped>
.home-view {
  width: min(100%, 1240px);
  margin-inline: auto;
  display: grid;
  gap: clamp(20px, 3.2vh, 36px);
}
.summit {
  display: flex;
  align-items: center;
  position: relative;
  overflow: hidden;
  border-radius: 23px;
  background: var(--summit-bg) center 68% / cover;
  color: light-dark(#122e56, #f5f8ff);
  min-height: clamp(224px, 30.5vh, 360px);
  width: 100%;
  aspect-ratio: 4 / 1;
  box-shadow:
    inset 0 0 0 1px #5165af18,
    var(--shadow);
}
.summit-copy {
  width: 45%;
  padding: clamp(22px, 3.5vh, 44px) 0 clamp(22px, 3.5vh, 44px)
    clamp(27px, 3.2vw, 50px);
}
.client-caption {
  display: inline-flex;
  align-items: center;
  gap: 8px;
  font-weight: 600;
  font-size: 12px;
  border-radius: 99px;
  letter-spacing: 0.02em;
  padding: 4px 12px;
  border: 1px solid light-dark(#ffffff77, #c7dfff29);
  color: light-dark(#23456d, #e0eaff);
  background: light-dark(#ffffff77, #adc9ff20);
  backdrop-filter: blur(12px);
}
.client-caption .status-dot {
  width: 7px;
  height: 7px;
}
.summit-copy h2 {
  font-size: clamp(27px, 2.55vw, 39px);
  font-weight: 700;
  line-height: 1.25;
  margin: 13px 0 7px;
  letter-spacing: -0.025em;
}
.summit-copy p {
  color: light-dark(#365780, #b9caea);
  font-size: 14px;
  overflow-wrap: anywhere;
  display: -webkit-box;
  -webkit-line-clamp: 2;
  -webkit-box-orient: vertical;
  overflow: hidden;
}
.summit-actions {
  display: flex;
  margin-top: clamp(18px, 2.9vh, 32px);
  gap: 12px;
}
.summit-actions .button {
  padding: 0 19px;
  height: 38px;
  border-radius: 999px;
  font-size: 13px;
  font-weight: 600;
}
.glass {
  border-color: light-dark(#ffffffa0, #ffffff30);
  background: light-dark(#ffffff99, #eeefff16);
  color: inherit;
  backdrop-filter: blur(12px);
  box-shadow: 0 1px 3px #1119490d;
}
.glass:hover {
  background: light-dark(#ffffffde, #ffffff33);
}
.home-heading {
  display: flex;
  align-items: center;
  justify-content: space-between;
  margin: 0 2px 12px;
}
.home-heading h2 {
  font-size: 19px;
  font-weight: 650;
}
.home-heading .text-button {
  gap: 3px;
}
.home-heading .chest-shortcut {
  margin-left: auto;
  padding-right: 14px;
  margin-right: 14px;
  border-right: 1px solid var(--line-strong);
  gap: 5px;
}
.home-controls {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  padding: 0 clamp(18px, 1.8vw, 30px);
  column-gap: clamp(32px, 4.5vw, 72px);
  position: relative;
}
.home-controls::after {
  content: "";
  position: absolute;
  inset: 22px auto 22px 50%;
  width: 1px;
  background: var(--line);
}
.home-control,
.home-link {
  display: flex;
  align-items: center;
  gap: 14px;
  padding-block: clamp(16px, 2.3vh, 26px);
}
.home-control:nth-child(n + 3) {
  border-top: 1px solid var(--line);
}
.home-control strong,
.home-link strong {
  font-size: 15px;
  line-height: 1.4;
}
.home-control p,
.home-link small {
  display: block;
  color: var(--muted);
  font-size: 12px;
  margin-top: 3px;
}
.home-control .switch,
.home-link > svg {
  margin-left: auto;
}
.home-links {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 16px;
}
.home-link {
  text-align: left;
  padding-inline: clamp(15px, 1.65vw, 26px);
  transition:
    background 0.16s,
    box-shadow 0.16s;
}
.home-link:hover {
  background: var(--panel-hover);
  box-shadow: var(--lift);
}
.home-link > svg {
  color: var(--muted);
}
.home-link:hover > svg {
  color: var(--accent);
}
.shortcut-icon {
  width: 42px;
  height: 42px;
  border-radius: 13px;
  display: grid;
  place-items: center;
  background: var(--accent-soft);
  color: var(--accent);
  flex: none;
}
.shortcut-icon.pink {
  color: var(--pink);
  background: color-mix(in srgb, var(--pink) 11%, transparent);
}
.shortcut-icon.indigo {
  color: var(--purple);
  background: var(--purple-soft);
}
@media (max-width: 1150px) {
  .summit-copy {
    width: 46%;
  }
  .summit-copy p {
    font-size: 13px;
  }
  .home-link,
  .home-control {
    gap: 10px;
  }
}
@media (max-height: 780px) {
  .home-view {
    gap: 18px;
  }
  .home-heading {
    margin-bottom: 9px;
  }
  .summit-copy {
    padding-block: 20px;
  }
  .summit-copy h2 {
    margin-top: 9px;
  }
  .home-control,
  .home-link {
    padding-block: 14px;
  }
}
</style>
