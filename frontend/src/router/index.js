import { createRouter, createWebHistory } from 'vue-router';
import { useAuthStore } from '../stores/auth.js';

const routes = [
  { path: '/login', name: 'login', component: () => import('../pages/LoginView.vue'), meta: { public: true, title: 'Sign in' } },
  { path: '/register', name: 'register', component: () => import('../pages/RegisterView.vue'), meta: { public: true, title: 'Create account' } },

  {
    path: '/',
    component: () => import('../layout/AppShell.vue'),
    meta: { requiresAuth: true },
    children: [
      { path: '', redirect: '/dashboard' },
      { path: 'dashboard', name: 'dashboard', component: () => import('../pages/DashboardView.vue'), meta: { title: 'Dashboard' } },
      { path: 'orders', name: 'orders', component: () => import('../pages/OrdersView.vue'), meta: { title: 'Orders' } },
      { path: 'orders/:id', name: 'order-detail', component: () => import('../pages/OrderDetailView.vue'), meta: { title: 'Order detail' } },
      { path: 'optimizer', name: 'optimizer', component: () => import('../pages/RouteOptimizerView.vue'), meta: { title: 'Route Optimizer' } },
      { path: 'predictions', name: 'predictions', component: () => import('../pages/AiPredictionsView.vue'), meta: { title: 'AI Predictions' } },
      { path: 'schedule', name: 'schedule', component: () => import('../pages/ScheduleView.vue'), meta: { title: 'Delivery Schedule' } },
      { path: 'tracking', name: 'tracking', component: () => import('../pages/TrackingView.vue'), meta: { title: 'Tracking' } },
      { path: 'history', name: 'history', component: () => import('../pages/HistoricalDataView.vue'), meta: { title: 'Historical Data' } },
      { path: 'analytics', name: 'analytics', component: () => import('../pages/AnalyticsView.vue'), meta: { title: 'Analytics' } },
      { path: 'journey', name: 'journey', component: () => import('../pages/DevelopmentJourneyView.vue'), meta: { title: 'Development Journey' } },
      { path: 'settings', name: 'settings', component: () => import('../pages/SettingsView.vue'), meta: { title: 'Settings' } },
      { path: ':pathMatch(.*)*', name: 'not-found', component: () => import('../pages/NotFoundView.vue'), meta: { title: 'Not found' } },
    ],
  },
];

const router = createRouter({
  history: createWebHistory(),
  routes,
  scrollBehavior() { return { top: 0 }; },
});

router.beforeEach(async (to) => {
  const auth = useAuthStore();
  if (!auth.config?.maps && auth.config !== undefined) {
    /* config already loaded in App.vue */
  }
  if (to.meta.requiresAuth && !auth.isAuthenticated) {
    // hydrate the session from a stored token before redirecting
    if (auth.token && !auth.user) await auth.fetchMe();
    if (!auth.isAuthenticated) {
      return { path: '/login', query: { next: to.fullPath } };
    }
  }
  if (to.meta.public && auth.isAuthenticated) return { path: '/dashboard' };
  return true;
});

router.afterEach((to) => {
  const base = 'DAWRA TN';
  document.title = to.meta.title ? `${to.meta.title} · ${base}` : base;
});

export default router;
