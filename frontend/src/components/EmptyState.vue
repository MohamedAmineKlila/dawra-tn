<script setup>
import AppIcon from './AppIcon.vue';

defineProps({
  /** AppIcon name — the icon set lives in components/AppIcon.vue */
  glyph: { type: String, default: 'info' },
  title: { type: String, default: 'Nothing here yet' },
  message: { type: String, default: '' },
});
</script>

<template>
  <div class="empty">
    <div class="glyph"><AppIcon :name="glyph" :size="34" :weight="1.6" /></div>
    <h4>{{ title }}</h4>
    <p v-if="message" class="tiny" style="max-width: 46ch; margin: 0 auto; line-height: 1.6">{{ message }}</p>
    <div v-if="$slots.default" class="mt-2"><slot /></div>
  </div>
</template>
