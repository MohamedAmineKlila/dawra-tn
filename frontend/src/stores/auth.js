import { defineStore } from 'pinia';
import api, { getToken, setToken } from '../lib/api.js';

export const useAuthStore = defineStore('auth', {
  state: () => ({
    token: getToken(),
    user: null,
    business: null,
    loading: false,
    error: null,
    config: { maps: { mode: 'demo', browserKey: null }, app: 'DAWRA TN', demo_mode: true },
  }),
  getters: {
    isAuthenticated: (s) => Boolean(s.token && s.user),
    role: (s) => s.user?.role || null,
    canManage: (s) => ['admin', 'manager'].includes(s.user?.role),
    isAdmin: (s) => s.user?.role === 'admin',
    initials: (s) =>
      (s.user?.name || '?')
        .split(/\s+/)
        .slice(0, 2)
        .map((w) => w[0])
        .join('')
        .toUpperCase(),
  },
  actions: {
    async loadConfig() {
      try {
        this.config = await api.get('/api/config');
      } catch {
        /* config is non-critical */
      }
    },
    async login(email, password) {
      this.loading = true;
      this.error = null;
      try {
        const res = await api.post('/api/auth/login', { email, password });
        this.token = res.token;
        this.user = res.user;
        this.business = res.business;
        setToken(res.token);
        return res;
      } catch (err) {
        this.error = err.message;
        throw err;
      } finally {
        this.loading = false;
      }
    },
    async register(payload) {
      this.loading = true;
      this.error = null;
      try {
        const res = await api.post('/api/auth/register', payload);
        this.token = res.token;
        this.user = res.user;
        this.business = res.business;
        setToken(res.token);
        return res;
      } catch (err) {
        this.error = err.message;
        throw err;
      } finally {
        this.loading = false;
      }
    },
    async fetchMe() {
      if (!this.token) return null;
      try {
        const res = await api.get('/api/auth/me');
        this.user = res.user;
        this.business = res.business;
        return res;
      } catch {
        this.logout();
        return null;
      }
    },
    logout() {
      this.user = null;
      this.business = null;
      this.token = '';
      setToken('');
    },
  },
});
