<script setup lang="ts">
import MiniWindow from "./companion/MiniWindow.vue";
import HeroInfoWindow from "./companion/HeroInfoWindow.vue";
import "./companion.css";
import { settings } from "./companion/useCompanion";
import { useAppearance } from "./useAppearance";

useAppearance(settings);

// Mini 在进入游戏时收起，英雄推荐窗持续到对局结束。
const mini = location.hash === "#champion-picker";
</script>

<template>
  <MiniWindow v-if="mini" />
  <HeroInfoWindow v-else />
</template>
