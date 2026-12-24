<script setup>
// avoid-ai-design-ignore-file: K7
// K7: focus styles are global in styles/main.css. SD4d: the 'word · word' separator is the signature label style.

import { ref, computed, onMounted, onUnmounted } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import { useAuthStore } from '../stores/auth.js';
import { useToastStore } from '../stores/toast.js';
import api from '../lib/api.js';
import Logo from '../components/Logo.vue';
import AppIcon from '../components/AppIcon.vue';

const route = useRoute();
const router = useRouter();
const auth = useAuthStore();
const toasts = useToastStore();

const open = ref(false);
const userMenu = ref(false);
const notifOpen = ref(false);
const notifications = ref([]);
const unread = ref(0);
const aiStatus = ref({ reachable: null, mode: '…' });

const nav = [
  { section: 'Operations' },
  { to: '/dashboard', label: 'Dashboard', icon: 'grid' },
  { to: '/orders', label: 'Orders', icon: 'package' },
  { to: '/optimizer', label: 'Route Optimizer', icon: 'route' },
  { to: '/predictions', label: 'AI Predictions', icon: 'pulse' },
  { to: '/schedule', label: 'Delivery Schedule', icon: 'calendar' },
  { to: '/tracking', label: 'Tracking', icon: 'pin' },
  { section: 'Intelligence' },
  { to: '/history', label: 'Historical Data', icon: 'database' },
  { to: '/analytics', label: 'Analytics', icon: 'chart' },
  { section: 'Project' },
  { to: '/journey', label: 'Development Journey', icon: 'flag' },
  { to: '/settings', label: 'Settings', icon: 'sliders' },
];

const pageTitle = computed(() => route.meta.title || 'DAWRA TN');

async function loadNotifications() {
  try {
    const res = await api.get('/api/notifications');
    notifications.value = res.notifications.slice(0, 12);
    unread.value = res.unread;
  } catch { /* non-critical */ }
}

async function loadAiStatus() {
  try {
    const res = await api.get('/api/predictions/status');
    aiStatus.value = { reachable: res.reachable, mode: res.mode };
  } catch {
    aiStatus.value = { reachable: false, mode: 'unreachable' };
  }
}

async function markRead(n) {
  try {
    await api.post(`/api/notifications/${n.id}/read`);
    n.is_read = 1;
    unread.value = notifications.value.filter((x) => !x.is_read).length;
  } catch (err) {
    toasts.error(err.message);
  }
}

async function markAllRead() {
  try {
    await api.post('/api/notifications/read-all');
    notifications.value.forEach((n) => (n.is_read = 1));
    unread.value = 0;
  } catch (err) {
    toasts.error(err.message);
  }
}

function logout() {
  auth.logout();
  router.push('/login');
}

let timer;
onMounted(() => {
  loadNotifications();
  loadAiStatus();
  timer = setInterval(() => {
    loadNotifications();
    loadAiStatus();
  }, 45000);
});
onUnmounted(() => clearInterval(timer));
</script>

<template>
  <div class="app-shell">
    <div v-if="open" class="scrim only-sm" @click="open = false"></div>

    <aside class="sidebar" :class="{ open }">
      <div style="padding: 20px 18px 14px">
        <Logo :size="38" light />
        <p style="font-size: 11.5px; color: #7f97b6; margin-top: 12px; line-height: 1.5">
          Smarter Routes. Faster Deliveries.<br />Better Business.
        </p>
      </div>

      <nav style="flex: 1; overflow-y: auto; padding-bottom: 14px">
        <template v-for="(item, i) in nav" :key="i">
          <div v-if="item.section" class="nav-section">{{ item.section }}</div>
          <RouterLink v-else :to="item.to" class="nav-link" :class="{ active: route.path.startsWith(item.to) }" @click="open = false">
            <span class="ico"><AppIcon :name="item.icon" :size="17" /></span>
            <span>{{ item.label }}</span>
            <span v-if="item.to === '/orders' && unread" class="count">{{ unread }}</span>
          </RouterLink>
        </template>
      </nav>

      <div style="padding: 14px 16px; border-top: 1px solid rgba(255,255,255,0.08)">
        <div class="row" style="gap: 10px">
          <span class="avatar" :style="{ background: auth.user?.avatar_color || '#0EA5A4' }">{{ auth.initials }}</span>
          <div style="min-width: 0">
            <div style="font-size: 13.5px; font-weight: 600; color: #fff; white-space: nowrap; overflow: hidden; text-overflow: ellipsis">
              {{ auth.user?.name }}
            </div>
            <div style="font-size: 11.5px; color: #7f97b6; text-transform: capitalize">{{ auth.user?.role }}</div>
          </div>
        </div>
        <button class="btn ghost sm" style="margin-top: 12px; width: 100%; color: #c7d7ea; border-color: rgba(255,255,255,0.16)" @click="logout">
          Sign out
        </button>
      </div>
    </aside>

    <div class="main">
      <header class="topbar">
        <button class="icon-btn only-sm" aria-label="Menu" @click="open = !open"><AppIcon name="menu" :size="18" /></button>
        <div>
          <div class="eyebrow hide-sm">{{ auth.business?.name || 'DAWRA TN' }}</div>
          <h2 style="font-size: 18px">{{ pageTitle }}</h2>
        </div>

        <div class="spacer"></div>

        <span class="badge" :class="aiStatus.reachable ? 'low' : 'scheduled'" :title="aiStatus.reachable ? 'Python ML service online' : 'Python ML service offline — fallback heuristic in use'">
          AI {{ aiStatus.reachable ? 'live' : 'offline' }}
        </span>
        <span class="badge plain" style="background: var(--bg-alt)" :title="'Google Maps integration mode'">
          Maps · {{ auth.config?.maps?.mode === 'google' ? 'Google' : 'demo' }}
        </span>

        <div style="position: relative">
          <button class="icon-btn" aria-label="Notifications" @click="notifOpen = !notifOpen">
            <span style="position: relative; display: grid; place-items: center">
              <AppIcon name="bell" :size="17" />
              <span
                v-if="unread"
                style="position: absolute; top: -7px; right: -9px; background: var(--red-500); color: #fff; font-size: 9.5px; font-weight: 700; padding: 1px 5px; border-radius: 99px"
              >{{ unread }}</span>
            </span>
          </button>

          <div v-if="notifOpen" class="card" style="position: absolute; right: 0; top: 44px; width: 370px; z-index: 60; box-shadow: var(--shadow-lg)">
            <div class="card-head">
              <h3>Notifications</h3>
              <button class="btn ghost sm" @click="markAllRead">Mark all read</button>
            </div>
            <div style="max-height: 380px; overflow-y: auto">
              <div
                v-for="n in notifications"
                :key="n.id"
                style="padding: 13px 18px; border-bottom: 1px solid var(--border); cursor: pointer"
                :style="{ background: n.is_read ? 'transparent' : 'var(--teal-50)' }"
                @click="markRead(n)"
              >
                <div class="row between" style="gap: 10px">
                  <strong style="font-size: 13.5px">{{ n.title }}</strong>
                  <span class="badge plain" :class="n.severity === 'high' ? 'high' : n.severity === 'medium' ? 'medium' : 'pending'">{{ n.severity }}</span>
                </div>
                <p class="tiny muted" style="margin-top: 5px; line-height: 1.5">{{ n.message }}</p>
                <div class="tiny muted mt-1">{{ n.created_at }}</div>
              </div>
              <div v-if="!notifications.length" class="empty" style="padding: 28px">
                <div class="glyph"><AppIcon name="bell" :size="30" :weight="1.6" /></div>
                <h4>No notifications yet</h4>
              </div>
            </div>
          </div>
        </div>

        <div style="position: relative">
          <button class="icon-btn" aria-label="Account" @click="userMenu = !userMenu">
            <span class="avatar" :style="{ background: auth.user?.avatar_color || '#0EA5A4', width: '26px', height: '26px', fontSize: '11px', borderRadius: '8px' }">{{ auth.initials }}</span>
          </button>
          <div v-if="userMenu" class="card" style="position: absolute; right: 0; top: 44px; width: 240px; z-index: 60; box-shadow: var(--shadow-lg); padding: 8px">
            <div style="padding: 10px 12px">
              <strong style="font-size: 14px">{{ auth.user?.name }}</strong>
              <div class="tiny muted">{{ auth.user?.email }}</div>
              <div class="mt-1"><span class="badge" :class="auth.role">{{ auth.role }}</span></div>
            </div>
            <hr class="divider" style="margin: 6px 0" />
            <button class="btn ghost sm" style="width: 100%; justify-content: flex-start" @click="router.push('/settings'); userMenu = false">
              <AppIcon name="sliders" :size="15" /> Profile settings
            </button>
            <button class="btn ghost sm" style="width: 100%; justify-content: flex-start; color: var(--red-600)" @click="logout">
              <AppIcon name="logout" :size="15" /> Sign out
            </button>
          </div>
        </div>
      </header>

      <RouterView v-slot="{ Component }">
        <component :is="Component" class="page" />
      </RouterView>
    </div>
  </div>
</template>
