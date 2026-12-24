<script setup>
// avoid-ai-design-ignore-file: T7, K7
import { ref, computed, onMounted } from 'vue';
import api from '../lib/api.js';
import { useToastStore } from '../stores/toast.js';
import { useAuthStore } from '../stores/auth.js';
import LoadingBlock from '../components/LoadingBlock.vue';
import EmptyState from '../components/EmptyState.vue';
import AppIcon from '../components/AppIcon.vue';
import { fmtDate, initials } from '../lib/format.js';

const toasts = useToastStore();
const auth = useAuthStore();

const loading = ref(true);
const error = ref('');
const tab = ref('profile');
const business = ref(null);
const settings = ref({});
const users = ref([]);
const aiStatus = ref(null);
const busy = ref(false);

const pw = ref({ currentPassword: '', newPassword: '', confirm: '' });
const bizForm = ref({ name: '', address: '', phone: '', depot_lat: '', depot_lng: '' });

const isAdmin = computed(() => auth.isAdmin);

const SETTING_LABELS = {
  depot_latitude: 'Depot latitude',
  depot_longitude: 'Depot longitude',
  default_service_type: 'Default service type',
  avg_fuel_consumption_l_per_100km: 'Fuel consumption (L / 100 km)',
  fuel_price_tnd_per_liter: 'Fuel price (TND / litre)',
  operator_hourly_cost_tnd: 'Operator hourly cost (TND)',
  max_stops_per_route: 'Max stops per route',
  delay_risk_threshold_high: 'High-risk threshold',
  delay_risk_threshold_medium: 'Medium-risk threshold',
};

async function load() {
  loading.value = true;
  error.value = '';
  try {
    const [b, s] = await Promise.all([api.get('/api/business'), api.get('/api/settings')]);
    business.value = b;
    settings.value = s.settings || {};
    bizForm.value = {
      name: b.business?.name || '',
      address: b.business?.address || '',
      phone: b.business?.phone || '',
      depot_lat: b.business?.depot_latitude ?? '',
      depot_lng: b.business?.depot_longitude ?? '',
    };
    if (auth.canManage) {
      const u = await api.get('/api/users');
      users.value = u.users || [];
    }
    try {
      aiStatus.value = await api.get('/api/predictions/status');
    } catch {
      aiStatus.value = { reachable: false };
    }
  } catch (err) {
    error.value = err.message;
  } finally {
    loading.value = false;
  }
}

async function changePassword() {
  if (pw.value.newPassword !== pw.value.confirm) {
    toasts.error('New passwords do not match');
    return;
  }
  busy.value = true;
  try {
    await api.post('/api/auth/change-password', {
      currentPassword: pw.value.currentPassword,
      newPassword: pw.value.newPassword,
    });
    toasts.success('Password updated');
    pw.value = { currentPassword: '', newPassword: '', confirm: '' };
  } catch (err) {
    toasts.error(err.message);
  } finally {
    busy.value = false;
  }
}

async function saveBusiness() {
  busy.value = true;
  try {
    const res = await api.patch('/api/business', {
      name: bizForm.value.name,
      address: bizForm.value.address,
      phone: bizForm.value.phone,
      depot_latitude: bizForm.value.depot_lat === '' ? undefined : Number(bizForm.value.depot_lat),
      depot_longitude: bizForm.value.depot_lng === '' ? undefined : Number(bizForm.value.depot_lng),
    });
    business.value = { ...business.value, business: res.business };
    toasts.success('Business profile saved');
  } catch (err) {
    toasts.error(err.message);
  } finally {
    busy.value = false;
  }
}

async function saveSettings() {
  busy.value = true;
  try {
    const res = await api.put('/api/settings', { settings: settings.value });
    settings.value = res.settings;
    toasts.success(`${res.updated} setting(s) saved`);
  } catch (err) {
    toasts.error(err.message);
  } finally {
    busy.value = false;
  }
}

async function toggleUser(u) {
  try {
    const res = await api.patch(`/api/users/${u.id}`, { is_active: u.is_active ? 0 : 1 });
    u.is_active = res.user.is_active;
    toasts.success(`${res.user.name} ${res.user.is_active ? 'activated' : 'deactivated'}`);
  } catch (err) {
    toasts.error(err.message);
  }
}

onMounted(load);
</script>

<template>
  <div>
    <div class="page-head">
      <div>
        <div class="eyebrow">Account &amp; workspace</div>
        <h1>Settings</h1>
        <p class="lede">
          Profile, security, workspace configuration and team management. Secrets (Google Maps key,
          JWT secret, database path) live in environment variables only — never in this UI.
        </p>
      </div>
    </div>

    <div v-if="error" class="alert error mb-2">{{ error }}</div>
    <LoadingBlock v-if="loading" label="Loading settings…" />

    <template v-else>
      <div class="tabs mb-3">
        <button class="tab" :class="{ active: tab === 'profile' }" @click="tab = 'profile'">Profile &amp; security</button>
        <button class="tab" :class="{ active: tab === 'workspace' }" @click="tab = 'workspace'">Workspace</button>
        <button class="tab" :class="{ active: tab === 'parameters' }" @click="tab = 'parameters'">Cost &amp; planning</button>
        <button v-if="auth.canManage" class="tab" :class="{ active: tab === 'team' }" @click="tab = 'team'">Team</button>
        <button class="tab" :class="{ active: tab === 'system' }" @click="tab = 'system'">System status</button>
      </div>

      <!-- PROFILE -->
      <div v-if="tab === 'profile'" class="grid two">
        <div class="card">
          <div class="card-head"><h3>Your profile</h3></div>
          <div class="card-body">
            <div class="row" style="gap: 16px">
              <span class="avatar" style="width: 56px; height: 56px; font-size: 20px; border-radius: 16px" :style="{ background: auth.user?.avatar_color || '#0EA5A4' }">
                {{ auth.initials }}
              </span>
              <div>
                <h3 style="font-size: 19px">{{ auth.user?.name }}</h3>
                <div class="tiny muted">{{ auth.user?.email }}</div>
                <div class="mt-1"><span class="badge" :class="auth.role">{{ auth.role }}</span></div>
              </div>
            </div>
            <hr class="divider" />
            <div class="tiny subtle" style="line-height: 2">
              Workspace · <strong>{{ business?.business?.name || '—' }}</strong><br />
              Signed in as {{ auth.user?.email }}<br />
              Member since {{ auth.user?.created_at ? fmtDate(auth.user.created_at) : '—' }}
            </div>
          </div>
        </div>

        <div class="card">
          <div class="card-head"><h3>Change password</h3></div>
          <div class="card-body col" style="gap: 13px">
            <div class="field">
              <label>Current password</label>
              <input v-model="pw.currentPassword" class="input" type="password" autocomplete="current-password" />
            </div>
            <div class="field">
              <label>New password</label>
              <input v-model="pw.newPassword" class="input" type="password" autocomplete="new-password" />
            </div>
            <div class="field">
              <label>Confirm new password</label>
              <input v-model="pw.confirm" class="input" type="password" autocomplete="new-password" />
            </div>
            <button class="btn primary" :disabled="busy" @click="changePassword">
              <span v-if="busy" class="spinner sm" style="border-top-color: #fff"></span>
              Update password
            </button>
            <div class="tiny muted">Passwords are hashed with bcrypt (cost 10) server-side.</div>
          </div>
        </div>
      </div>

      <!-- WORKSPACE -->
      <div v-else-if="tab === 'workspace'" class="grid two">
        <div class="card">
          <div class="card-head"><h3>Business profile</h3></div>
          <div class="card-body col" style="gap: 13px">
            <div class="field"><label>Business name</label><input v-model="bizForm.name" class="input" :disabled="!auth.canManage" /></div>
            <div class="field"><label>Address</label><input v-model="bizForm.address" class="input" :disabled="!auth.canManage" /></div>
            <div class="field"><label>Phone</label><input v-model="bizForm.phone" class="input" :disabled="!auth.canManage" /></div>
            <div class="form-grid">
              <div class="field"><label>Depot latitude</label><input v-model="bizForm.depot_lat" class="input" :disabled="!auth.canManage" /></div>
              <div class="field"><label>Depot longitude</label><input v-model="bizForm.depot_lng" class="input" :disabled="!auth.canManage" /></div>
            </div>
            <button v-if="auth.canManage" class="btn primary" :disabled="busy" @click="saveBusiness">Save profile</button>
          </div>
        </div>

        <div class="card">
          <div class="card-head"><h3>Workspace statistics</h3></div>
          <div class="card-body">
            <div class="stat-inline" v-if="business">
              <div class="s"><div class="k">Orders</div><div class="v mono">{{ business.counts?.orders ?? 0 }}</div></div>
              <div class="s"><div class="k">Customers</div><div class="v mono">{{ business.counts?.customers ?? 0 }}</div></div>
              <div class="s"><div class="k">Operators</div><div class="v mono">{{ business.counts?.operators ?? 0 }}</div></div>
              <div class="s"><div class="k">Routes</div><div class="v mono">{{ business.counts?.routes ?? 0 }}</div></div>
            </div>
            <hr class="divider" />
            <div class="tiny muted" style="line-height: 1.7">
              Data isolation: every query in the API is scoped to your business_id, so workspaces never
              see each other's records.
            </div>
          </div>
        </div>
      </div>

      <!-- PARAMETERS -->
      <div v-else-if="tab === 'parameters'">
        <div class="card">
          <div class="card-head">
            <h3>Cost &amp; planning parameters</h3>
            <span class="tiny muted">used to label savings estimates</span>
          </div>
          <div class="card-body">
            <div class="form-grid">
              <div v-for="(label, key) in SETTING_LABELS" :key="key" class="field">
                <label>{{ label }}</label>
                <input v-model="settings[key]" class="input" :disabled="!auth.canManage" />
              </div>
            </div>
            <div class="row mt-3" style="gap: 12px">
              <button v-if="auth.canManage" class="btn primary" :disabled="busy" @click="saveSettings">
                <span v-if="busy" class="spinner sm" style="border-top-color: #fff"></span>
                Save parameters
              </button>
              <span class="tiny muted">These values only scale the estimates — they never change model output.</span>
            </div>
          </div>
        </div>
      </div>

      <!-- TEAM -->
      <div v-else-if="tab === 'team'">
        <div class="card">
          <div class="card-head">
            <h3>Team members</h3>
            <span class="tiny muted">{{ users.length }} users</span>
          </div>
          <div class="table-wrap">
            <table class="data">
              <thead>
                <tr><th>User</th><th>Role</th><th>Status</th><th class="right">Actions</th></tr>
              </thead>
              <tbody>
                <tr v-for="u in users" :key="u.id">
                  <td>
                    <div class="row" style="gap: 10px">
                      <span class="avatar" style="width: 30px; height: 30px; font-size: 11px; border-radius: 9px" :style="{ background: u.avatar_color || '#0EA5A4' }">
                        {{ initials(u.name) }}
                      </span>
                      <div>
                        <div class="cell-title">{{ u.name }}</div>
                        <div class="cell-sub">{{ u.email }}</div>
                      </div>
                    </div>
                  </td>
                  <td><span class="badge" :class="u.role">{{ u.role }}</span></td>
                  <td>
                    <span class="badge" :class="u.is_active ? 'low' : 'pending'">{{ u.is_active ? 'active' : 'disabled' }}</span>
                  </td>
                  <td class="right">
                    <button v-if="isAdmin && u.id !== auth.user?.id" class="btn sm" @click="toggleUser(u)">
                      {{ u.is_active ? 'Disable' : 'Enable' }}
                    </button>
                    <span v-else-if="u.id === auth.user?.id" class="tiny muted">that's you</span>
                  </td>
                </tr>
              </tbody>
            </table>
          </div>
        </div>
        <div class="alert info mt-3">
          <AppIcon name="info" :size="16" />
          <div>
            Roles: <strong>admin</strong> (everything incl. pitstop progress),
            <strong>manager</strong> (orders, routes, scheduling, imports),
            <strong>operator</strong> (own deliveries only).
          </div>
        </div>
      </div>

      <!-- SYSTEM -->
      <div v-else class="grid two">
        <div class="card">
          <div class="card-head"><h3>Integration status</h3></div>
          <div class="card-body col" style="gap: 12px">
            <div class="row between card pad" style="padding: 12px 15px">
              <div>
                <strong style="font-size: 13.5px">Google Maps</strong>
                <div class="tiny muted">Mode decided by GOOGLE_MAPS_API_KEY</div>
              </div>
              <span class="badge" :class="auth.config?.maps?.mode === 'google' ? 'low' : 'medium'">
                {{ auth.config?.maps?.mode === 'google' ? 'configured' : 'demo mode' }}
              </span>
            </div>
            <div class="row between card pad" style="padding: 12px 15px">
              <div>
                <strong style="font-size: 13.5px">Python ML service</strong>
                <div class="tiny muted">delay prediction + EDA endpoints</div>
              </div>
              <span class="badge" :class="aiStatus?.reachable ? 'low' : 'medium'">
                {{ aiStatus?.reachable ? 'reachable' : 'offline (fallback)' }}
              </span>
            </div>
            <div class="row between card pad" style="padding: 12px 15px">
              <div>
                <strong style="font-size: 13.5px">Database</strong>
                <div class="tiny muted">SQLite via node:sqlite</div>
              </div>
              <span class="badge low">connected</span>
            </div>
          </div>
        </div>

        <div class="card">
          <div class="card-head"><h3>Secrets &amp; environment</h3></div>
          <div class="card-body">
            <div class="alert warn mb-2">
              <AppIcon name="alert" :size="16" />
              <div class="tiny">
                No secret is ever exposed through the API. The following are read from environment
                variables on the server only.
              </div>
            </div>
            <div class="tiny subtle" style="line-height: 2.1; font-family: var(--mono)">
              JWT_SECRET<br />
              GOOGLE_MAPS_API_KEY<br />
              AI_SERVICE_URL<br />
              PORT · NODE_ENV · DB_PATH<br />
              CORS_ORIGIN
            </div>
            <hr class="divider" />
            <div class="tiny muted" style="line-height: 1.7">
              Workspace login accounts ship with the baseline dataset so reviewers can explore each role. Change
              the admin password before any real deployment.
            </div>
          </div>
        </div>
      </div>
    </template>
  </div>
</template>
