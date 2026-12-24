<script setup>
// avoid-ai-design-ignore-file: K7, SD4d
// K7: focus styles are global in styles/main.css. SD4d: the 'word · word' separator is the signature label style.

import { ref, computed, onMounted } from 'vue';
import { useRouter } from 'vue-router';
import api from '../lib/api.js';
import { useToastStore } from '../stores/toast.js';
import { useAuthStore } from '../stores/auth.js';
import LoadingBlock from '../components/LoadingBlock.vue';
import EmptyState from '../components/EmptyState.vue';
import MapView from '../components/MapView.vue';
import AppIcon from '../components/AppIcon.vue';
import { fmt1, fmtTime, fmtDateTime, statusClass, timeAgo } from '../lib/format.js';

const router = useRouter();
const toasts = useToastStore();
const auth = useAuthStore();

const loading = ref(true);
const error = ref('');
const overview = ref(null);
const events = ref([]);
const history = ref([]);
const mine = ref(null);
const tab = ref('live');
const busy = ref(false);

const isOperator = computed(() => auth.role === 'operator');

async function load() {
  loading.value = true;
  error.value = '';
  try {
    const calls = [api.get('/api/tracking/events'), api.get('/api/tracking/history', { limit: 25 })];
    if (isOperator.value) calls.push(api.get('/api/tracking/mine'));
    else calls.unshift(api.get('/api/tracking/overview'));
    const [ov, ev, hs, mn] = await Promise.all(calls);
    if (isOperator.value) {
      mine.value = mn;
      events.value = ev.events || [];
      history.value = hs.history || [];
    } else {
      overview.value = ov;
      events.value = ev.events || [];
      history.value = hs.history || [];
    }
  } catch (err) {
    error.value = err.message;
  } finally {
    loading.value = false;
  }
}

const activeList = computed(() => overview.value?.active || []);
const delayedList = computed(() => overview.value?.delayed || []);

const mapMarkers = computed(() =>
  activeList.value
    .filter((d) => d.latitude && d.longitude)
    .map((d) => ({
      lat: d.latitude,
      lng: d.longitude,
      label: `${d.order_number} — ${d.customer_name}`,
      kind: d.status === 'delayed' ? 'delayed' : d.status === 'in_progress' ? 'stop' : 'scheduled',
    }))
);

async function setStatus(d, status) {
  busy.value = true;
  try {
    await api.post(`/api/tracking/${d.order_id}/status`, { status });
    toasts.success(`${d.order_number} → ${status.replace('_', ' ')}`);
    await load();
  } catch (err) {
    toasts.error(err.message);
  } finally {
    busy.value = false;
  }
}

onMounted(load);
</script>

<template>
  <div>
    <div class="page-head">
      <div>
        <div class="eyebrow">Module 7 · Delivery tracking</div>
        <h1>Tracking</h1>
        <p class="lede" v-if="overview">{{ overview.disclaimer }}</p>
        <p class="lede" v-else>Follow your assigned deliveries and update their status as you go.</p>
      </div>
      <button class="btn" @click="load"><AppIcon name="refresh" :size="14" /> Refresh</button>
    </div>

    <div v-if="error" class="alert error mb-2">{{ error }}</div>
    <LoadingBlock v-if="loading" label="Loading tracking…" />

    <!-- ================= OPERATOR ================= -->
    <template v-else-if="isOperator && mine">
      <div class="grid kpi mb-3">
        <div class="card kpi is-navy">
          <div class="label">My deliveries today</div>
          <div class="value mono">{{ mine.deliveries.length }}</div>
          <div class="delta muted">{{ mine.date }}</div>
        </div>
        <div class="card kpi is-green">
          <div class="label">Completed</div>
          <div class="value mono">{{ mine.deliveries.filter((d) => d.status === 'delivered').length }}</div>
          <div class="delta muted">of {{ mine.deliveries.length }} planned</div>
        </div>
        <div class="card kpi is-amber">
          <div class="label">Past days</div>
          <div class="value mono">{{ mine.past.length }}</div>
          <div class="delta muted">recent history rows</div>
        </div>
      </div>

      <div class="card">
        <div class="card-head"><h3>Today's run · {{ mine.operator?.name }}</h3></div>
        <div v-if="mine.deliveries.length" class="table-wrap">
          <table class="data">
            <thead>
              <tr><th>Stop</th><th>Order</th><th>Address</th><th>Promised</th><th>Status</th><th class="right">Update</th></tr>
            </thead>
            <tbody>
              <tr v-for="d in mine.deliveries" :key="d.delivery_id">
                <td class="mono">{{ d.stop_sequence || '—' }}</td>
                <td>
                  <div class="cell-title mono">{{ d.order_number }}</div>
                  <div class="cell-sub">{{ d.customer_name }}</div>
                </td>
                <td>
                  <div style="max-width: 260px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap">{{ d.address }}</div>
                  <div class="cell-sub">{{ d.district }} · {{ d.customer_phone }}</div>
                </td>
                <td class="mono nowrap">{{ d.promised_at ? String(d.promised_at).slice(11, 16) : '—' }}</td>
                <td><span class="badge" :class="statusClass(d.status)">{{ d.status }}</span></td>
                <td class="right">
                  <div class="row" style="gap: 6px; justify-content: flex-end">
                    <button v-if="d.status === 'scheduled'" class="btn sm" @click="setStatus(d, 'in_progress')">Start</button>
                    <button v-if="d.status === 'in_progress'" class="btn sm primary" @click="setStatus(d, 'delivered')">Delivered</button>
                    <button v-if="['scheduled', 'in_progress'].includes(d.status)" class="btn sm ghost" @click="setStatus(d, 'delayed')">Delayed</button>
                  </div>
                </td>
              </tr>
            </tbody>
          </table>
        </div>
        <div v-else class="card-body">
          <EmptyState glyph="pin" title="No deliveries assigned today" message="Check back tomorrow, or contact your dispatcher." />
        </div>
      </div>
    </template>

    <!-- ================= MANAGER ================= -->
    <template v-else-if="overview">
      <div class="grid kpi mb-3">
        <div class="card kpi is-navy">
          <div class="label">Active deliveries</div>
          <div class="value mono">{{ overview.summary.active }}</div>
          <div class="delta muted">scheduled · in progress · delayed</div>
        </div>
        <div class="card kpi is-green">
          <div class="label">In progress</div>
          <div class="value mono">{{ overview.summary.in_progress }}</div>
          <div class="delta muted">{{ overview.summary.scheduled }} waiting</div>
        </div>
        <div class="card kpi" :class="overview.summary.delayed ? 'is-red' : 'is-green'">
          <div class="label">Delayed / overdue</div>
          <div class="value mono">{{ overview.summary.delayed }}</div>
          <div class="delta muted">past promised time or flagged</div>
        </div>
        <div class="card kpi is-green">
          <div class="label">Delivered today</div>
          <div class="value mono">{{ overview.summary.delivered_today }}</div>
          <div class="delta muted">{{ overview.date }}</div>
        </div>
      </div>

      <div class="tabs mb-3">
        <button class="tab" :class="{ active: tab === 'live' }" @click="tab = 'live'">Live board</button>
        <button class="tab" :class="{ active: tab === 'delayed' }" @click="tab = 'delayed'">
          Delayed ({{ delayedList.length }})
        </button>
        <button class="tab" :class="{ active: tab === 'history' }" @click="tab = 'history'">History</button>
        <button class="tab" :class="{ active: tab === 'events' }" @click="tab = 'events'">Event feed</button>
      </div>

      <template v-if="tab === 'live'">
        <div class="grid sidebar-right mb-3">
          <div class="card">
            <div class="card-head">
              <h3>Active deliveries</h3>
              <span class="tiny muted">positions are planned stops, not GPS</span>
            </div>
            <div v-if="activeList.length" class="table-wrap">
              <table class="data">
                <thead>
                  <tr><th>Order</th><th>Operator</th><th>Scheduled</th><th>Route</th><th>Status</th><th class="right">Update</th></tr>
                </thead>
                <tbody>
                  <tr v-for="d in activeList" :key="d.delivery_id" class="clickable" @click="router.push(`/orders/${d.order_id}`)">
                    <td>
                      <div class="cell-title mono">{{ d.order_number }}</div>
                      <div class="cell-sub">{{ d.customer_name }} · {{ d.district }}</div>
                    </td>
                    <td>
                      <template v-if="d.operator_name">
                        <div class="cell-title">{{ d.operator_name }}</div>
                        <div class="cell-sub">{{ d.vehicle_type }}</div>
                      </template>
                      <span v-else class="muted tiny">unassigned</span>
                    </td>
                    <td class="mono nowrap tiny">{{ d.scheduled_date }} {{ fmtTime(d.scheduled_start) }}</td>
                    <td class="tiny">{{ d.route_name || '—' }}</td>
                    <td>
                      <span class="badge" :class="statusClass(d.status)">{{ d.status }}</span>
                      <div v-if="d.promised_at" class="tiny muted mt-1">promised {{ String(d.promised_at).slice(11, 16) }}</div>
                    </td>
                    <td class="right" @click.stop>
                      <div class="row" style="gap: 6px; justify-content: flex-end">
                        <button v-if="d.status === 'scheduled'" class="btn sm" :disabled="busy" @click="setStatus(d, 'in_progress')">Start</button>
                        <button v-if="d.status === 'in_progress'" class="btn sm primary" :disabled="busy" @click="setStatus(d, 'delivered')">Delivered</button>
                        <button v-if="['scheduled', 'in_progress'].includes(d.status)" class="btn sm ghost" :disabled="busy" @click="setStatus(d, 'delayed')">Delay</button>
                      </div>
                    </td>
                  </tr>
                </tbody>
              </table>
            </div>
            <div v-else class="card-body">
              <EmptyState glyph="pin" title="No active deliveries" message="Everything scheduled for today is complete." />
            </div>
          </div>

          <div class="col" style="gap: 18px">
            <MapView :markers="mapMarkers" :origin="{ lat: 36.8065, lng: 10.1815, label: 'Depot' }" :height="330" />
            <div class="card">
              <div class="card-head"><h3>Operators on shift</h3></div>
              <div class="card-body col" style="gap: 12px">
                <div v-for="op in overview.operators" :key="op.id" class="row between" style="gap: 10px">
                  <div>
                    <strong style="font-size: 13.5px">{{ op.name }}</strong>
                    <div class="tiny muted">{{ op.vehicle_type }} · {{ op.total_today }} stops today</div>
                  </div>
                  <div class="row" style="gap: 6px">
                    <span v-if="op.in_progress" class="badge in_progress">{{ op.in_progress }} active</span>
                    <span v-if="op.delayed" class="badge high">{{ op.delayed }} late</span>
                    <span v-if="!op.in_progress && !op.delayed && op.scheduled" class="badge pending">{{ op.scheduled }} waiting</span>
                    <span v-if="!op.total_today" class="badge plain muted">idle</span>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>
      </template>

      <template v-else-if="tab === 'delayed'">
        <div v-if="delayedList.length" class="card">
          <div class="table-wrap">
            <table class="data">
              <thead>
                <tr><th>Order</th><th>Customer</th><th>Operator</th><th>Promised</th><th>Status</th><th class="right">Action</th></tr>
              </thead>
              <tbody>
                <tr v-for="d in delayedList" :key="d.delivery_id">
                  <td>
                    <div class="cell-title mono">{{ d.order_number }}</div>
                    <div class="cell-sub">{{ d.district }}</div>
                  </td>
                  <td>{{ d.customer_name }}</td>
                  <td>{{ d.operator_name || '—' }}</td>
                  <td class="mono nowrap">{{ d.promised_at ? String(d.promised_at).slice(5, 16) : '—' }}</td>
                  <td><span class="badge" :class="statusClass(d.status)">{{ d.status }}</span></td>
                  <td class="right">
                    <button class="btn sm primary" @click="setStatus(d, 'delivered')">Mark delivered</button>
                    <button class="btn sm ghost" @click="router.push(`/orders/${d.order_id}`)">Open</button>
                  </td>
                </tr>
              </tbody>
            </table>
          </div>
        </div>
        <EmptyState v-else glyph="check" title="No delayed deliveries" message="Nothing is overdue right now." />
      </template>

      <template v-else-if="tab === 'history'">
        <div class="card">
          <div class="table-wrap">
            <table class="data">
              <thead>
                <tr><th>Order</th><th>Customer</th><th>Operator</th><th>Delivered</th><th>Promised</th><th>Status</th></tr>
              </thead>
              <tbody>
                <tr v-for="h in history" :key="h.id" class="clickable" @click="router.push(`/orders/${h.order_id}`)">
                  <td class="cell-title mono">{{ h.order_number || `#${h.order_id}` }}</td>
                  <td>{{ h.customer_name }}</td>
                  <td>{{ h.operator_name || '—' }}</td>
                  <td class="mono nowrap tiny">{{ h.delivered_at || h.completed_at || '—' }}</td>
                  <td class="mono nowrap tiny">{{ h.promised_at || '—' }}</td>
                  <td><span class="badge" :class="statusClass(h.status)">{{ h.status }}</span></td>
                </tr>
              </tbody>
            </table>
          </div>
        </div>
      </template>

      <template v-else>
        <div class="card">
          <div style="max-height: 560px; overflow-y: auto">
            <div v-for="e in events" :key="e.id" class="row" style="gap: 12px; padding: 14px 20px; border-bottom: 1px solid var(--border); align-items: flex-start">
              <span
                class="avatar"
                style="width: 30px; height: 30px; font-size: 12px; border-radius: 9px"
                :style="{ background: e.severity === 'high' ? '#EF4444' : e.severity === 'medium' ? '#F59E0B' : '#0EA5A4' }"
              >!</span>
              <div style="flex: 1; min-width: 0">
                <div style="font-size: 13.5px; font-weight: 600">{{ e.title }}</div>
                <div class="tiny muted" style="margin-top: 3px; line-height: 1.5">{{ e.message }}</div>
              </div>
              <div class="tiny muted nowrap">{{ timeAgo(e.created_at) }}</div>
            </div>
            <div v-if="!events.length" class="empty"><div class="glyph"><AppIcon name="clock" :size="30" :weight="1.6" /></div><h4>No events yet</h4></div>
          </div>
        </div>
      </template>
    </template>

    <div v-if="overview" class="alert warn mt-3">
      <AppIcon name="alert" :size="16" />
      <div>
        <strong>Not live GPS.</strong> {{ overview.disclaimer }} Coordinates shown are the planned
        delivery points recorded in the schedule.
      </div>
    </div>
  </div>
</template>
