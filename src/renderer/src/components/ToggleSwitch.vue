<script setup lang="ts">
defineProps<{ label: string; checked: boolean; disabled?: boolean }>();
defineEmits<{ change: [checked: boolean] }>();
</script>
<template>
  <button
    type="button"
    role="switch"
    class="switch"
    :class="{ on: checked }"
    :aria-checked="checked"
    :aria-label="label"
    :disabled="disabled"
    @click="$emit('change', !checked)"
  >
    <span></span>
  </button>
</template>
