<script setup>
// avoid-ai-design-ignore-file: K7
// K7: focus styles are global in styles/main.css. SD4d: the 'word · word' separator is the signature label style.

import { onMounted, onUnmounted } from 'vue';
import AppIcon from './AppIcon.vue';

const props = defineProps({
  title: String,
  wide: Boolean,
  busy: Boolean,
});
const emit = defineEmits(['close']);

function onKey(e) {
  if (e.key === 'Escape' && !props.busy) emit('close');
}
onMounted(() => window.addEventListener('keydown', onKey));
onUnmounted(() => window.removeEventListener('keydown', onKey));
</script>

<template>
  <div class="modal-backdrop" @click.self="!busy && emit('close')">
    <div class="modal" :class="{ wide }" role="dialog" aria-modal="true" :aria-label="title">
      <div class="modal-head">
        <h3>{{ title }}</h3>
        <button class="icon-btn" aria-label="Close dialog" :disabled="busy" @click="emit('close')">
          <AppIcon name="close" :size="16" />
        </button>
      </div>
      <div class="modal-body"><slot /></div>
      <div v-if="$slots.footer" class="modal-foot"><slot name="footer" /></div>
    </div>
  </div>
</template>
