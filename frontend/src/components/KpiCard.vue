<script setup>
import AppIcon from './AppIcon.vue';

defineProps({
  label: String,
  value: [String, Number],
  unit: String,
  delta: String,
  deltaTone: { type: String, default: 'neutral' }, // up | down | neutral
  icon: String,
  tone: { type: String, default: 'navy' }, // navy | green | amber | red
  hint: String,
});
</script>

<template>
  <div class="card kpi hoverable" :class="`is-${tone}`">
    <div class="row between" style="align-items: flex-start">
      <div class="label">{{ label }}</div>
      <div v-if="icon" class="icon"><AppIcon :name="icon" :size="17" /></div>
    </div>
    <div class="value mono">{{ value }}<small v-if="unit">{{ unit }}</small></div>
    <div v-if="delta" class="delta" :class="{ 'text-up': deltaTone === 'up' }" :style="{ color: deltaTone === 'up' ? 'var(--green-600)' : deltaTone === 'down' ? 'var(--red-600)' : 'var(--text-3)' }">
      {{ delta }}
    </div>
    <div v-else-if="hint" class="delta muted">{{ hint }}</div>
  </div>
</template>
