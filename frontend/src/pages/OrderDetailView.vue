<script setup>
// avoid-ai-design-ignore-file: K7
// K7: focus styles are global in styles/main.css. SD4d: the 'word · word' separator is the signature label style.

import { ref, computed, onMounted } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import api from '../lib/api.js';
import { useToastStore } from '../stores/toast.js';
import { useAuthStore } from '../stores/auth.js';
import LoadingBlock from '../components/LoadingBlock.vue';
import EmptyState from '../components/EmptyState.vue';
import ModalDialog from '../components/ModalDialog.vue';
import MapView from '../components/MapView.vue';
import AppIcon from '../components/AppIcon.vue';
import { fmt1, fmtDate, fmtDateTime, fmtPct, statusClass, STATUS_LABEL } from '../lib/format.js';

const route = useRoute();
const router = useRouter();
const toasts = useToastStore();
const auth = useAuthStore();

const loading = ref(true);
const error = ref('');
const order = ref(null);
const predictions = ref([]);
const deliveries = ref([]);
const stops = ref([]);
const timeline = ref([]);

const editing = ref(false);
const saving = ref(false);
const editError = ref('');
const editForm = ref({});

const NEXT_ACTION = {
  pending: { label: 'Schedule', to: 'scheduled' },
  scheduled: { label: 'Start delivery', to: 'in_progress' },
  in_progress: { label: 'Mark delivered', to: 'delivered' },
  delayed: { label: 'Mark delivered', to: 'delivered' },
  cancelled: { label: 'Reopen as pending', to: 'pending' },
};

const canEdit = computed(() => auth.canManage);
const nextAction = computed(() => (order.value ? NEXT_ACTION[order.value.status] : null));

const latestPrediction = computed(() => predictions.value[0] || null);

const mapMarkers = computed(() => {
  if (!order.value?.latitude || !order.value?.longitude) return [];
  return [{ lat: order.value.latitude, lng: order.value.longitude, label: order.value.customer_name, kind: order.value.status === 'delayed' ? 'delayed' : 'stop' }];
});

async function load() {
  loading.value = true;
  error.value = '';
  try {
    const res = await api.get(`/api/orders/${route.params.id}`);
    order.value = res.order;
    predictions.value = res.predictions || [];
    deliveries.value = res.deliveries || [];
    stops.value = res.stops || [];
    timeline.value = res.timeline || [];
  } catch (err) {
    error.value = err.message;
  } finally {
    loading.value = false;
  }
}

function startEdit() {
  const o = order.value;
  editForm.value = {
    customer_name: o.customer_name,
    customer_phone: o.customer_phone || '',
    address: o.address,
    district: o.district || '',
    latitude: o.latitude ?? '',
    longitude: o.longitude ?? '',
    priority: o.priority || 'normal',
    items_count: o.items_count ?? 1,
    service_type: o.service_type || 'same_day',
    notes: o.notes || '',
    promised_at: o.promised_at ? String(o.promised_at).slice(0, 16).replace(' ', 'T') : '',
  };
  editError.value = '';
  editing.value = true;
}

async function saveEdit() {
  editError.value = '';
  saving.value = true;
  try {
    const f = editForm.value;
    const res = await api.patch(`/api/orders/${order.value.id}`, {
      ...f,
      latitude: f.latitude === '' ? null : Number(f.latitude),
      longitude: f.longitude === '' ? null : Number(f.longitude),
      items_count: Number(f.items_count) || 1,
      promised_at: f.promised_at ? `${f.promised_at}:00` : null,
    });
    order.value = res.order;
    editing.value = false;
    toasts.success('Order updated');
    await load();
  } catch (err) {
    editError.value = err.message;
  } finally {
    saving.value = false;
  }
}

async function advance() {
  if (!nextAction.value) return;
  try {
    const res = await api.post(`/api/orders/${order.value.id}/status`, { status: nextAction.value.to });
    order.value = res.order;
    toasts.success(`Status → ${STATUS_LABEL[res.order.status]}`);
    await load();
  } catch (err) {
    toasts.error(err.message);
  }
}

async function remove() {
  if (!confirm(`Delete order ${order.value.reference}? This cannot be undone.`)) return;
  try {
    await api.del(`/api/orders/${order.value.id}?force=true`);
    toasts.success('Order deleted');
    router.push('/orders');
  } catch (err) {
    toasts.error(err.message);
  }
}

async function runPrediction() {
  const o = order.value;
  try {
    const res = await api.post('/api/predictions/predict', {
      order_id: o.id,
      distance_km: o.distance_km ?? undefined,
      hour_of_day: new Date().getHours(),
      day_of_week: new Date().toLocaleDateString('en-GB', { weekday: 'long' }),
      items_count: o.items_count ?? 1,
      priority: o.priority,
      service_type: o.service_type,
    });
    toasts.success(`Delay risk: ${res.prediction.risk_level} (${fmtPct(res.prediction.delay_probability * 100)})`);
    await load();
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
        <button class="btn ghost sm mb-1" @click="router.push('/orders')"><AppIcon name="chevron-left" :size="14" /> Back to orders</button>
        <div class="eyebrow">Order detail</div>
        <h1 class="mono">{{ order?.reference || '…' }}</h1>
        <p class="lede" v-if="order">
          {{ order.customer_name }} · {{ order.address }}
          <span v-if="order.district">, {{ order.district }}</span>
        </p>
      </div>
      <div class="row" style="gap: 10px" v-if="order">
        <span class="badge" :class="statusClass(order.status)" style="font-size: 13px; padding: 7px 14px">
          {{ STATUS_LABEL[order.status] || order.status }}
        </span>
        <button v-if="canEdit" class="btn" @click="startEdit"><AppIcon name="edit" :size="15" /> Edit</button>
        <button v-if="nextAction && canEdit" class="btn primary" @click="advance">{{ nextAction.label }}</button>
        <button v-if="canEdit" class="btn danger" @click="remove">Delete</button>
      </div>
    </div>

    <div v-if="error" class="alert error mb-2">{{ error }}</div>
    <LoadingBlock v-if="loading" label="Loading order…" />

    <template v-else-if="order">
      <div class="grid sidebar-right">
        <div class="col" style="gap: 18px">
          <!-- summary -->
          <div class="card">
            <div class="card-head"><h3>Order summary</h3></div>
            <div class="card-body">
              <div class="stat-inline">
                <div class="s"><div class="k">Distance from depot</div><div class="v mono">{{ order.distance_km != null ? fmt1(order.distance_km) + ' km' : '—' }}</div></div>
                <div class="s"><div class="k">Items</div><div class="v mono">{{ order.items_count ?? '—' }}</div></div>
                <div class="s"><div class="k">Priority</div><div class="v" style="text-transform: capitalize">{{ order.priority }}</div></div>
                <div class="s"><div class="k">Service</div><div class="v" style="text-transform: capitalize; font-size: 17px">{{ (order.service_type || '').replace('_', ' ') }}</div></div>
                <div class="s"><div class="k">Promised</div><div class="v mono" style="font-size: 17px">{{ order.promised_at ? String(order.promised_at).slice(5, 16) : '—' }}</div></div>
                <div class="s"><div class="k">Delivered</div><div class="v mono" style="font-size: 17px">{{ order.delivered_at ? String(order.delivered_at).slice(5, 16) : '—' }}</div></div>
              </div>
              <hr class="divider" />
              <div class="row wrap" style="gap: 24px">
                <div>
                  <div class="k tiny muted" style="text-transform: uppercase; letter-spacing: 0.07em; font-weight: 700">Customer</div>
                  <div class="mt-1"><strong>{{ order.customer_name }}</strong></div>
                  <div class="tiny muted">{{ order.customer_phone || 'no phone' }}</div>
                </div>
                <div>
                  <div class="k tiny muted" style="text-transform: uppercase; letter-spacing: 0.07em; font-weight: 700">Assigned operator</div>
                  <div class="mt-1"><strong>{{ order.operator_name || 'Unassigned' }}</strong></div>
                  <div class="tiny muted">{{ order.operator_vehicle || '—' }}</div>
                </div>
                <div v-if="order.notes">
                  <div class="k tiny muted" style="text-transform: uppercase; letter-spacing: 0.07em; font-weight: 700">Notes</div>
                  <div class="mt-1 tiny" style="max-width: 34ch">{{ order.notes }}</div>
                </div>
              </div>
            </div>
          </div>

          <!-- prediction -->
          <div class="card">
            <div class="card-head">
              <h3 class="row" style="gap: 8px"><AppIcon name="pulse" :size="16" /> AI delay prediction</h3>
              <button v-if="canEdit" class="btn sm" @click="runPrediction">Run prediction</button>
            </div>
            <div class="card-body">
              <div v-if="latestPrediction" class="col" style="gap: 14px">
                <div class="row wrap" style="gap: 26px">
                  <div>
                    <div class="tiny muted" style="text-transform: uppercase; font-weight: 700; letter-spacing: 0.07em">Delay probability</div>
                    <div class="mono" style="font-size: 28px; font-weight: 800" :style="{ color: latestPrediction.risk_level === 'high' ? 'var(--red-600)' : latestPrediction.risk_level === 'medium' ? 'var(--amber-600)' : 'var(--green-600)' }">
                      {{ fmtPct((latestPrediction.delay_probability ?? 0) * 100) }}
                    </div>
                  </div>
                  <div>
                    <div class="tiny muted" style="text-transform: uppercase; font-weight: 700; letter-spacing: 0.07em">Risk level</div>
                    <div class="mt-1"><span class="badge" :class="latestPrediction.risk_level">{{ latestPrediction.risk_level }}</span></div>
                  </div>
                  <div>
                    <div class="tiny muted" style="text-transform: uppercase; font-weight: 700; letter-spacing: 0.07em">Estimated duration</div>
                    <div class="mono" style="font-size: 22px; font-weight: 800">{{ latestPrediction.estimated_duration_min ?? '—' }} min</div>
                  </div>
                  <div>
                    <div class="tiny muted" style="text-transform: uppercase; font-weight: 700; letter-spacing: 0.07em">Model source</div>
                    <div class="mt-1"><span class="badge plain" :class="latestPrediction.source === 'ai_service' ? 'low' : 'scheduled'">{{ latestPrediction.source === 'ai_service' ? 'Live ML model' : 'Heuristic fallback' }}</span></div>
                  </div>
                </div>

                <div v-if="(latestPrediction.top_reasons || []).length">
                  <div class="tiny muted mb-1" style="text-transform: uppercase; font-weight: 700; letter-spacing: 0.07em">Top reasons</div>
                  <ul style="margin: 0; padding-left: 18px; display: grid; gap: 6px; font-size: 13.5px; color: var(--text-2)">
                    <li v-for="(r, i) in latestPrediction.top_reasons" :key="i">{{ r }}</li>
                  </ul>
                </div>

                <div class="alert" :class="latestPrediction.source === 'ai_service' ? 'info' : 'warn'">
                  <AppIcon :name="latestPrediction.source === 'ai_service' ? 'info' : 'alert'" :size="16" />
                  <div>
                    {{ latestPrediction.disclaimer || 'Predictions are decision support only — verify before dispatching.' }}
                  </div>
                </div>
              </div>
              <EmptyState v-else glyph="pulse" title="No prediction yet" message="Run a prediction to see delay risk for this order.">
                <button v-if="canEdit" class="btn primary sm" @click="runPrediction">Run prediction</button>
              </EmptyState>
            </div>
          </div>

          <!-- route stops -->
          <div class="card">
            <div class="card-head"><h3>Route assignments</h3></div>
            <div v-if="stops.length" class="table-wrap">
              <table class="data">
                <thead><tr><th>#</th><th>Route</th><th>Date</th><th class="right">Seq</th><th>Status</th></tr></thead>
                <tbody>
                  <tr v-for="s in stops" :key="s.id">
                    <td class="mono">{{ s.sequence }}</td>
                    <td>
                      <div class="cell-title">Route #{{ s.route_id }}</div>
                      <div class="cell-sub">{{ s.route_number || '' }}</div>
                    </td>
                    <td>{{ s.route_date }}</td>
                    <td class="right mono">{{ s.sequence }}</td>
                    <td><span class="badge" :class="statusClass(s.status)">{{ s.status }}</span></td>
                  </tr>
                </tbody>
              </table>
            </div>
            <div v-else class="card-body">
              <EmptyState glyph="route" title="Not on any route yet" message="Use the Route Optimizer to add this order to an optimised route." />
            </div>
          </div>

          <!-- timeline -->
          <div class="card">
            <div class="card-head"><h3>Activity timeline</h3></div>
            <div class="card-body">
              <div class="journey" style="padding-left: 0">
                <div v-for="(t, i) in timeline" :key="i" class="journey-item" style="padding-left: 52px; padding-bottom: 20px">
                  <div class="journey-node" :class="{ completed: i === 0 }" style="left: 0">
                    <span style="font-size: 10px">{{ i === 0 ? '●' : '○' }}</span>
                  </div>
                  <div style="font-size: 14px; font-weight: 600">{{ t.title || t.event }}</div>
                  <div class="tiny muted" style="margin-top: 3px">
                    {{ t.detail }} <span v-if="t.at">· {{ fmtDateTime(t.at) }}</span>
                  </div>
                </div>
                <div v-if="!timeline.length" class="empty" style="padding: 20px">
                  <div class="glyph"><AppIcon name="clock" :size="30" :weight="1.6" /></div><h4>No events recorded</h4>
                </div>
              </div>
            </div>
          </div>
        </div>

        <!-- right column -->
        <div class="col" style="gap: 18px">
          <MapView
            :markers="mapMarkers"
            :origin="{ lat: 36.8065, lng: 10.1815, label: 'Depot' }"
            :height="300"
            :show-legend="false"
          />
          <div class="card pad">
            <div class="eyebrow">Meta</div>
            <div class="tiny subtle mt-2" style="line-height: 2">
              Created · {{ fmtDateTime(order.created_at) }}<br />
              Order date · {{ fmtDate(order.order_date) }}<br />
              Updated · {{ fmtDateTime(order.updated_at) }}<br />
              Business · {{ auth.business?.name || '—' }}
            </div>
          </div>
          <div v-if="deliveries.length" class="card">
            <div class="card-head"><h3>Delivery records</h3></div>
            <div class="card-body tiny subtle" style="line-height: 1.9">
              <div v-for="d in deliveries" :key="d.id">
                <strong>{{ d.status }}</strong> · {{ d.attempt_number ? `attempt ${d.attempt_number}` : 'attempt 1' }}
                <span v-if="d.delivered_at">· {{ fmtDateTime(d.delivered_at) }}</span>
                <span v-if="d.delay_minutes">· {{ d.delay_minutes }} min late</span>
              </div>
            </div>
          </div>
        </div>
      </div>
    </template>

    <!-- edit modal -->
    <ModalDialog v-if="editing" title="Edit order" :busy="saving" @close="editing = false">
      <div v-if="editError" class="alert error mb-2">{{ editError }}</div>
      <form class="col" style="gap: 14px" @submit.prevent="saveEdit">
        <div class="form-grid">
          <div class="field"><label>Customer name *</label><input v-model="editForm.customer_name" class="input" /></div>
          <div class="field"><label>Phone</label><input v-model="editForm.customer_phone" class="input" /></div>
        </div>
        <div class="field"><label>Address *</label><input v-model="editForm.address" class="input" /></div>
        <div class="form-grid">
          <div class="field"><label>District</label><input v-model="editForm.district" class="input" /></div>
          <div class="field"><label>Priority</label>
            <select v-model="editForm.priority" class="select">
              <option value="low">Low</option><option value="normal">Normal</option>
              <option value="high">High</option><option value="urgent">Urgent</option>
            </select>
          </div>
        </div>
        <div class="form-grid">
          <div class="field"><label>Latitude</label><input v-model="editForm.latitude" class="input" /></div>
          <div class="field"><label>Longitude</label><input v-model="editForm.longitude" class="input" /></div>
        </div>
        <div class="form-grid">
          <div class="field"><label>Promised at</label><input v-model="editForm.promised_at" class="input" type="datetime-local" /></div>
          <div class="field"><label>Items</label><input v-model="editForm.items_count" class="input" type="number" min="1" /></div>
        </div>
        <div class="form-grid">
          <div class="field"><label>Service type</label>
            <select v-model="editForm.service_type" class="select">
              <option value="same_day">Same day</option><option value="next_day">Next day</option>
              <option value="express">Express</option><option value="standard">Standard</option>
            </select>
          </div>
          <div class="field"><label>Notes</label><input v-model="editForm.notes" class="input" /></div>
        </div>
      </form>
      <template #footer>
        <button class="btn" :disabled="saving" @click="editing = false">Cancel</button>
        <button class="btn primary" :disabled="saving" @click="saveEdit">
          <span v-if="saving" class="spinner sm" style="border-top-color: #fff"></span>
          {{ saving ? 'Saving…' : 'Save changes' }}
        </button>
      </template>
    </ModalDialog>
  </div>
</template>
