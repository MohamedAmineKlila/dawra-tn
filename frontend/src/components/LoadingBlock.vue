<script setup>
defineProps({
  label: { type: String, default: 'Loading…' },
  small: Boolean,
});
</script>

<template>
  <div class="loading" :style="small ? { padding: '24px 12px' } : {}">
    <div class="spinner" :class="{ sm: small }"></div>
    <div class="tiny" style="font-weight: 600">{{ label }}</div>
  </div>
</template>

<script>
export default { name: 'LoadingBlock' };
</script>
