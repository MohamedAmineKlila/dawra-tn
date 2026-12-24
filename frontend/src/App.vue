<script setup>
import { onMounted } from 'vue';
import { RouterView } from 'vue-router';
import { useAuthStore } from './stores/auth.js';
import { useToastStore } from './stores/toast.js';
import AppIcon from './components/AppIcon.vue';

const auth = useAuthStore();
const toasts = useToastStore();

const TOAST_ICON = { success: 'check', error: 'close', warn: 'alert', info: 'info' };

onMounted(() => {
  auth.loadConfig();
});
</script>

<template>
  <RouterView />

  <div class="toasts" aria-live="polite">
    <div v-for="t in toasts.items" :key="t.id" class="toast" :class="t.kind" role="status" @click="toasts.dismiss(t.id)">
      <AppIcon :name="TOAST_ICON[t.kind] || 'info'" :size="16" :weight="2" style="flex-shrink: 0; margin-top: 2px" />
      <span>{{ t.message }}</span>
    </div>
  </div>
</template>
