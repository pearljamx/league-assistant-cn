<script setup lang="ts">
import { onMounted, onUnmounted, ref } from "vue";
import BrandMark from "../BrandMark.vue";

const visible = ref(
  !window.matchMedia("(prefers-reduced-motion: reduce)").matches,
);
let timer: number;
onMounted(() => {
  timer = window.setTimeout(() => (visible.value = false), 560);
});
onUnmounted(() => window.clearTimeout(timer));
</script>
<template>
  <div v-if="visible" class="brand-splash" aria-hidden="true">
    <BrandMark class="brand-splash-art" :size="84" />
    <strong>PEARLJAM <b>HEX</b></strong>
  </div>
</template>
<style scoped>
.brand-splash {
  position: fixed;
  inset: 0;
  display: flex;
  flex-direction: column;
  justify-content: center;
  align-items: center;
  gap: 18px;
  z-index: 100;
  pointer-events: none;
  background:
    radial-gradient(ellipse at center, var(--accent-soft), transparent 62%),
    var(--bg);
  font-size: 20px;
  letter-spacing: 0.025em;
  animation: welcome 0.53s ease-in both;
}
.brand-splash b {
  color: var(--accent);
}
@keyframes welcome {
  55% {
    opacity: 1;
  }
  100% {
    opacity: 0;
    transform: scale(1.025);
  }
}
</style>
