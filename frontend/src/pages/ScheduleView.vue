<script setup>
// avoid-ai-design-ignore-file: K7
// K7: focus styles are global in styles/main.css. SD4d: the 'word · word' separator is the signature label style.

import { ref, computed, onMounted, watch } from 'vue';
import { useRouter } from 'vue-router';
import api from '../lib/api.js';
import { useToastStore } from '../stores/toast.js';
import { useAuthStore } from '../stores/auth.js';
import LoadingBlock from '../components/LoadingBlock.vue';
import EmptyState from '../components/EmptyState.vue';
import AppIcon from '../components/AppIcon.vue';
import { fmt1, fmtTime, statusClass } from '../lib/format.js';

const router = useRouter();
const toasts = useToastStore();
const auth = useAuthStore();

const loading = ref(true);
const error = ref('');
const date = ref(new Date().toISOString().slice(0, 10));
const day = ref(null);
const week = ref(null);
const suggestions = ref([]);
const tab = ref('day');
const busy = ref(false);
const assignFor = ref(null); // unscheduled order being assigned
const assignOperator = ref(null);
const assignTime = ref('09:00');

const canManage = computed(() => auth.canManage);

async function load() {
  loading.value = true;
  error.value = '';
  try {
    const [d, w] = await Promise.all([
      api.get('/api/schedule', { date: date.value }),
      api.get('/api/schedule/week', { start: weekStart.value }),
    ]);
    day.value = d;
    week.value = w;
  } catch (err) {
    error.value = err.message;
  } finally {
    loading.value = false;
  }
}

const weekStart = computed(() => {
  const d = new Date(`${date.value}T00:00:00`);
  const offset = (d.getDay() + 6) % 7; // Monday-first
  d.setDate(d.getDate() - offset);
  return d.toISOString().slice(0, 10);
});

watch(date, load);
onMounted(load);

function shiftDate(days) {
  const d = new Date(`${date.value}T00:00:00`);
  d.setDate(d.getDate() + days);
  date.value = d.toISOString().slice(0, 10);
}

async function assign() {
  if (!assignFor.value || !assignOperator.value) {
    toasts.warn('Choose an operator first');
    return;
  }
  busy.value = true;
  try {
    const res = await api.post('/api/schedule/assign', {
      order_id: assignFor.value.id,
      operator_id: Number(assignOperator.value),
      scheduled_date: date.value,
      scheduled_start: `${date.value} ${assignTime.value}:00`,
    });
    if (res.capacity_warning) toasts.warn(res.capacity_warning);
    else toasts.success(`${assignFor.value.order_number} assigned`);
    if (res.conflicts?.length) toasts.warn(`${res.conflicts.length} conflict(s) detected — see the conflicts list`);
    assignFor.value = null;
    await load();
  } catch (err) {
    toasts.error(err.message);
  } finally {
    busy.value = false;
  }
}

async function unassign(d) {
  busy.value = true;
  try {
    await api.del(`/api/schedule/${d.id}`);
    toasts.success('Assignment removed');
    await load();
  } catch (err) {
    toasts.error(err.message);
  } finally {
    busy.value = false;
  }
}

async function generateSuggestions() {
  busy.value = true;
  try {
    const res = await api.post('/api/schedule/suggest', { date: date.value });
    suggestions.value = res.suggestions || [];
    if (!suggestions.value.length) toasts.warn(res.message || 'No unassigned orders to suggest');
    else toasts.success(`${suggestions.value.length} suggestion(s) generated`);
  } catch (err) {
    toasts.error(err.message);
  } finally {
    busy.value = false;
  }
}

async function applySuggestion(s) {
  try {
    await api.post('/api/schedule/assign', {
      order_id: s.order_id,
      operator_id: s.suggested_operator_id,
      scheduled_date: date.value,
      scheduled_start: `${date.value} 09:00:00`,
    });
    toasts.success(`${s.order_number} → ${s.suggested_operator}`);
    suggestions.value = suggestions.value.filter((x) => x.order_id !== s.order_id);
    await load();
  } catch (err) {
    toasts.error(err.message);
  }
}

async function updateDeliveryStatus(d, status) {
  try {
    await api.post(`/api/tracking/${d.order_id}/status`, { status });
    toasts.success(`${d.order_number} → ${status}`);
    await load();
  } catch (err) {
    toasts.error(err.message);
  }
}

const conflicts = computed(() => day.value?.conflicts || []);
</script>

<template>
  <div>
    <div class="page-head">
      <div>
        <div class="eyebrow">Module 6 · Delivery scheduling</div>
        <h1>Delivery Schedule</h1>
        <p class="lede">
          Plan the day, balance operator workload and catch double-bookings before they happen.
          Assignments update order status automatically.
        </p>
      </div>
      <div class="row" style="gap: 10px">
        <button class="btn" aria-label="Previous day" @click="shiftDate(-1)"><AppIcon name="chevron-left" :size="15" /></button>
        <input v-model="date" class="input" type="date" style="width: 165px" aria-label="Schedule date" />
        <button class="btn" aria-label="Next day" @click="shiftDate(1)"><AppIcon name="chevron-right" :size="15" /></button>
        <button class="btn" @click="date = new Date().toISOString().slice(0, 10)">Today</button>
      </div>
    </div>

    <div v-if="error" class="alert error mb-2">{{ error }}</div>

    <LoadingBlock v-if="loading" label="Loading schedule…" />

    <template v-else-if="day">
      <div class="grid kpi mb-3">
        <div class="card kpi is-navy">
          <div class="label">Deliveries planned</div>
          <div class="value mono">{{ day.summary.total }}</div>
          <div class="delta muted">{{ day.date }}</div>
        </div>
        <div class="card kpi is-green">
          <div class="label">Operators working</div>
          <div class="value mono">{{ day.summary.assigned_operators }}</div>
          <div class="delta muted">of {{ day.operators.length }} total</div>
        </div>
        <div class="card" :class="day.summary.unassigned ? 'kpi is-amber' : 'kpi is-green'">
          <div class="label">Unassigned stops</div>
          <div class="value mono">{{ day.summary.unassigned }}</div>
          <div class="delta muted">{{ day.summary.unscheduled_orders }} unscheduled orders</div>
        </div>
        <div class="card kpi" :class="day.summary.conflicts ? 'is-red' : 'is-green'">
          <div class="label">Conflicts</div>
          <div class="value mono">{{ day.summary.conflicts }}</div>
          <div class="delta muted">capacity / timing overlaps</div>
        </div>
      </div>

      <div class="tabs mb-3">
        <button class="tab" :class="{ active: tab === 'day' }" @click="tab = 'day'">Day plan</button>
        <button class="tab" :class="{ active: tab === 'week' }" @click="tab = 'week'">Week overview</button>
        <button class="tab" :class="{ active: tab === 'conflicts' }" @click="tab = 'conflicts'">
          Conflicts ({{ conflicts.length }})
        </button>
      </div>

      <!-- ================= DAY ================= -->
      <template v-if="tab === 'day'">
        <div class="grid sidebar-right">
          <div class="col" style="gap: 18px">
            <div class="card">
              <div class="card-head">
                <h3>Planned deliveries</h3>
                <span class="tiny muted">sorted by start time</span>
              </div>
              <div v-if="day.deliveries.length" class="table-wrap">
                <table class="data">
                  <thead>
                    <tr>
                      <th>Start</th>
                      <th>Order</th>
                      <th>Operator</th>
                      <th class="right">Dist</th>
                      <th>Status</th>
                      <th class="right">Actions</th>
                    </tr>
                  </thead>
                  <tbody>
                    <tr v-for="d in day.deliveries" :key="d.id" class="clickable" @click="router.push(`/orders/${d.order_id}`)">
                      <td class="mono nowrap">{{ fmtTime(d.scheduled_start) }}</td>
                      <td>
                        <div class="cell-title mono">{{ d.order_number }}</div>
                        <div class="cell-sub">{{ d.customer_name }} · {{ d.district }}</div>
                      </td>
                      <td>
                        <template v-if="d.operator_name">
                          <div class="cell-title">{{ d.operator_name }}</div>
                          <div class="cell-sub">{{ d.vehicle_type }}</div>
                        </template>
                        <span v-else class="badge scheduled">unassigned</span>
                      </td>
                      <td class="right mono">{{ d.distance_km != null ? fmt1(d.distance_km) + ' km' : '—' }}</td>
                      <td><span class="badge" :class="statusClass(d.status)">{{ d.status }}</span></td>
                      <td class="right" @click.stop>
                        <div class="row" style="gap: 6px; justify-content: flex-end">
                          <select
                            v-if="canManage"
                            class="select"
                            style="padding: 5px 8px; font-size: 12.5px; width: 125px"
                            :value="d.status"
                            @change="updateDeliveryStatus(d, $event.target.value)"
                          >
                            <option value="scheduled">Scheduled</option>
                            <option value="in_progress">In progress</option>
                            <option value="delivered">Delivered</option>
                            <option value="delayed">Delayed</option>
                            <option value="failed">Failed</option>
                          </select>
                          <button v-if="canManage && d.operator_id" class="btn sm ghost" title="Remove assignment" aria-label="Remove assignment" @click="unassign(d)"><AppIcon name="close" :size="14" /></button>
                        </div>
                      </td>
                    </tr>
                  </tbody>
                </table>
              </div>
              <div v-else class="card-body">
                <EmptyState glyph="calendar" title="Nothing scheduled for this day" message="Assign an unscheduled order on the right, or generate suggestions." />
              </div>
            </div>

            <div class="card">
              <div class="card-head">
                <h3>Unscheduled orders</h3>
                <button v-if="canManage" class="btn sm" :disabled="busy" @click="generateSuggestions">
                  <AppIcon name="user-plus" :size="15" /> Suggest assignments
                </button>
              </div>

              <div v-if="suggestions.length" class="card-body" style="border-bottom: 1px solid var(--border); background: var(--teal-50)">
                <div class="tiny eyebrow mb-1">Load-balanced suggestions (proximity + free capacity)</div>
                <div class="col" style="gap: 8px">
                  <div v-for="s in suggestions" :key="s.order_id" class="row between card pad" style="padding: 10px 14px; gap: 12px">
                    <div>
                      <strong class="mono" style="font-size: 13.5px">{{ s.order_number }}</strong>
                      <span class="tiny muted"> · {{ s.customer_name }} · {{ s.district }}</span>
                      <div class="tiny muted mt-1">→ {{ s.suggested_operator }} ({{ s.current_load }}/{{ s.capacity }} stops)</div>
                    </div>
                    <button class="btn sm primary" @click="applySuggestion(s)">Apply</button>
                  </div>
                </div>
              </div>

              <div v-if="day.unscheduled.length" class="table-wrap">
                <table class="data">
                  <thead>
                    <tr><th>Order</th><th>Priority</th><th>Promised</th><th class="right">Dist</th><th class="right">Assign</th></tr>
                  </thead>
                  <tbody>
                    <tr v-for="o in day.unscheduled" :key="o.id">
                      <td>
                        <div class="cell-title mono">{{ o.order_number }}</div>
                        <div class="cell-sub">{{ o.customer_name }} · {{ o.district }}</div>
                      </td>
                      <td><span class="badge" :class="{ urgent: o.priority === 'urgent', high_priority: o.priority === 'high' }">{{ o.priority }}</span></td>
                      <td class="mono nowrap tiny">{{ o.promised_at ? String(o.promised_at).slice(11, 16) : '—' }}</td>
                      <td class="right mono">{{ o.distance_km != null ? fmt1(o.distance_km) : '—' }}</td>
                      <td class="right">
                        <button v-if="canManage" class="btn sm" @click="assignFor = o; assignOperator = null">Assign…</button>
                        <button v-else class="btn sm ghost" @click="router.push(`/orders/${o.id}`)">Open</button>
                      </td>
                    </tr>
                  </tbody>
                </table>
              </div>
              <div v-else class="card-body">
                <div class="empty" style="padding: 24px">
                  <div class="glyph"><AppIcon name="check" :size="32" :weight="1.7" /></div>
                  <h4>All orders for this day are scheduled</h4>
                </div>
              </div>
            </div>
          </div>

          <!-- operators -->
          <div class="col" style="gap: 18px">
            <div class="card">
              <div class="card-head"><h3>Operator workload</h3></div>
              <div class="card-body col" style="gap: 14px">
                <div v-for="op in day.operators" :key="op.id">
                  <div class="row between tiny" style="gap: 8px">
                    <strong>{{ op.name }}</strong>
                    <span class="mono muted">{{ op.stops_today }}/{{ op.max_stops_per_day }} stops</span>
                  </div>
                  <div class="progress mt-1" :class="{ amber: op.stops_today >= op.max_stops_per_day, red: op.stops_today > op.max_stops_per_day }">
                    <span :style="{ width: `${Math.min(100, (op.stops_today / Math.max(1, op.max_stops_per_day)) * 100)}%` }"></span>
                  </div>
                  <div class="tiny muted mt-1">
                    {{ op.vehicle_type }} · {{ fmt1(op.distance_today) }} km planned
                    <span v-if="!op.is_active"> · deactivated</span>
                  </div>
                </div>
                <div v-if="!day.operators.length" class="tiny muted">No delivery operators defined yet.</div>
              </div>
            </div>

            <div class="card pad">
              <div class="eyebrow">Planning rules</div>
              <ul class="tiny subtle" style="margin: 10px 0 0; padding-left: 17px; line-height: 1.85">
                <li>Capacity warning when an operator reaches max stops/day.</li>
                <li>Conflicts flag overlapping time windows and capacity breaches.</li>
                <li>Removing an assignment returns the order to pending.</li>
              </ul>
            </div>
          </div>
        </div>
      </template>

      <!-- ================= WEEK ================= -->
      <template v-else-if="tab === 'week'">
        <div class="grid" style="grid-template-columns: repeat(auto-fit, minmax(200px, 1fr))">
          <div
            v-for="(d, i) in (week?.days || [])"
            :key="d.date"
            class="card pad hoverable"
            :style="d.date === date ? { borderColor: 'var(--teal-500)', boxShadow: 'var(--ring)' } : {}"
            style="cursor: pointer"
            @click="date = d.date; tab = 'day'"
          >
            <div class="row between">
              <strong>{{ d.label }}</strong>
              <span class="tiny muted mono">{{ d.date.slice(5) }}</span>
            </div>
            <div class="mono" style="font-size: 27px; font-weight: 800; margin-top: 10px">{{ d.count }}</div>
            <div class="tiny muted">deliveries</div>
            <div class="row mt-2" style="gap: 8px">
              <span v-if="d.delayed" class="badge high">{{ d.delayed }} delayed</span>
              <span v-if="d.pending_orders" class="badge pending">{{ d.pending_orders }} orders</span>
              <span v-if="!d.delayed && !d.pending_orders" class="badge low">clear</span>
            </div>
            <div class="mt-2" style="max-height: 130px; overflow-y: auto">
              <div v-for="x in d.deliveries.slice(0, 6)" :key="x.id" class="tiny" style="padding: 4px 0; border-top: 1px solid var(--border)">
                <span class="mono">{{ fmtTime(x.scheduled_start) }}</span>
                {{ x.order_number }} · {{ x.operator_name || 'unassigned' }}
              </div>
              <div v-if="d.deliveries.length > 6" class="tiny muted" style="padding-top: 5px">
                +{{ d.deliveries.length - 6 }} more…
              </div>
            </div>
            <div v-if="i === -1"></div>
          </div>
        </div>
        <div class="alert info mt-3">
          <AppIcon name="info" :size="16" />
          <div>Week starts Monday ({{ week?.start }}). Click a day to open its plan.</div>
        </div>
      </template>

      <!-- ================= CONFLICTS ================= -->
      <template v-else>
        <div v-if="conflicts.length" class="col" style="gap: 12px">
          <div v-for="(c, i) in conflicts" :key="i" class="card pad" style="border-left: 4px solid var(--red-500)">
            <div class="row between" style="gap: 12px">
              <div>
                <strong>{{ c.type === 'capacity' ? 'Capacity exceeded' : c.type === 'overlap' ? 'Time overlap' : 'Conflict' }}</strong>
                <div class="tiny subtle mt-1" style="line-height: 1.6">{{ c.message || c.detail || JSON.stringify(c) }}</div>
              </div>
              <span class="badge high">{{ c.type || 'issue' }}</span>
            </div>
          </div>
        </div>
        <EmptyState
          v-else
          glyph="check"
          title="No conflicts on this day"
          message="Operator capacity and time windows are all compatible."
        />
      </template>
    </template>

    <!-- assign modal -->
    <div v-if="assignFor" class="modal-backdrop" @click.self="assignFor = null">
      <div class="modal" style="width: min(520px, 100%)">
        <div class="modal-head">
          <h3>Assign {{ assignFor.order_number }}</h3>
          <button class="icon-btn" aria-label="Close" @click="assignFor = null"><AppIcon name="close" :size="16" /></button>
        </div>
        <div class="modal-body col" style="gap: 14px">
          <div class="tiny subtle">
            {{ assignFor.customer_name }} · {{ assignFor.district }}
            <span v-if="assignFor.promised_at"> · promised {{ String(assignFor.promised_at).slice(11, 16) }}</span>
          </div>
          <div class="field">
            <label>Delivery operator</label>
            <select v-model="assignOperator" class="select">
              <option :value="null" disabled>Select an operator…</option>
              <option v-for="op in day.operators" :key="op.id" :value="op.id">
                {{ op.name }} — {{ op.stops_today }}/{{ op.max_stops_per_day }} stops ({{ op.vehicle_type }})
              </option>
            </select>
          </div>
          <div class="field">
            <label>Start time</label>
            <input v-model="assignTime" class="input" type="time" />
          </div>
        </div>
        <div class="modal-foot">
          <button class="btn" @click="assignFor = null">Cancel</button>
          <button class="btn primary" :disabled="busy || !assignOperator" @click="assign">
            <span v-if="busy" class="spinner sm" style="border-top-color: #fff"></span>
            Assign
          </button>
        </div>
      </div>
    </div>
  </div>
</template>
