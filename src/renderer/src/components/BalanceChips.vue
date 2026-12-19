<script setup lang="ts">
import type { BalanceChip } from "../../../shared/aram-balance";

defineProps<{ chips: BalanceChip[]; source?: string }>();
</script>

<template>
  <div
    v-if="chips.length"
    class="balance-chips"
    :title="
      '大乱斗平衡调整' +
      (source ? ' · 来源 ' + source : '') +
      '（海克斯大乱斗是否沿用以客户端为准）'
    "
  >
    <span
      v-for="chip in chips"
      :key="chip.key"
      :class="['balance-chip', chip.buff ? 'buff' : 'nerf']"
      >{{ chip.text }}</span
    >
  </div>
</template>

<style scoped>
.balance-chips {
  display: flex;
  flex-wrap: wrap;
  gap: 3px;
}
.balance-chip {
  font-size: 11px;
  line-height: 16px;
  padding: 0 5px;
  border-radius: 3px;
  white-space: nowrap;
}
.balance-chip.buff {
  color: var(--green);
  background: var(--green-soft);
}
.balance-chip.nerf {
  color: var(--red);
  background: var(--red-soft);
}
</style>
