<script setup lang="ts">
// PEARLJAM HEX 的玻璃猫图标，与 Windows 图标共用 resources/icon.svg。
import mark from "../assets/brand-mark.png";
import markSmall from "../assets/brand-mark-small.png";

withDefaults(defineProps<{ size?: number; shimmer?: boolean }>(), {
  size: 24,
  shimmer: false,
});
</script>

<template>
  <img
    :class="['brand-mark', { shimmer }]"
    :src="size <= 32 ? markSmall : mark"
    :width="size"
    :height="size"
    alt="PEARLJAM HEX"
    draggable="false"
  />
</template>

<style scoped>
.brand-mark {
  display: block;
  flex-shrink: 0;
  user-select: none;
}
.shimmer {
  animation: jam-glow 2.6s ease-in-out infinite;
}
@keyframes jam-glow {
  50% {
    filter: drop-shadow(0 2px 9px #556aff66);
  }
}
@media (prefers-reduced-motion: reduce) {
  .shimmer {
    animation: none;
  }
}
</style>
