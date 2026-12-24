<script setup>
// avoid-ai-design-ignore-file: K7
// K7: focus styles are global in styles/main.css. SD4d: the 'word · word' separator is the signature label style.

import { ref, computed, onMounted, watch } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import api from '../lib/api.js';
import { useToastStore } from '../stores/toast.js';
import LoadingBlock from '../components/LoadingBlock.vue';
import EmptyState from '../components/EmptyState.vue';
import ModalDialog from '../components/ModalDialog.vue';
import AppIcon from '../components/AppIcon.vue';
import { fmtInt, fmt1, fmtDate, statusClass, STATUS_LABEL } from '../lib/format.js';

const route = useRoute();
const router = useRouter();
const toasts = useToastStore();

const loading = ref(true);
const error = ref('');
const orders = ref([]);
const total = ref(0);
const page = ref(1);
const limit = ref(20);
const stats = ref(null);

const filters = ref({
  search: route.query.search || '',
  status: route.query.status || '',
  risk: route.query.risk || '',
  district: route.query.district || '',
  sort: route.query.sort || 'newest',
});

const showCreate = ref(false);
const creating = ref(false);
const createError = ref('');
const form = ref(blankForm());

function blankForm() {
  return {
    customer_name: '',
    customer_phone: '',
    address: '',
    district: '',
    latitude: '',
    longitude: '',
    order_date: new Date().toISOString().slice(0, 10),
    promised_at: '',
    priority: 'normal',
    items_count: 1,
    service_type: 'same_day',
    notes: '',
  };
}

const districts = ['Tunis', 'Ariana', 'Ben Arous', 'Manouba', 'Radès', 'Ben Salem', 'Ettadhamen', 'Megrine', 'Cherguia', 'El Ouedina', 'La Marsa', 'Gammarth', 'Le Bardo', 'Carthage', 'El Manar', 'Ennasr'];

const pages = computed(() => Math.max(1, Math.ceil(total.value / limit.value)));

async function load() {
  loading.value = true;
  error.value = '';
  try {
    const [res, st] = await Promise.all([
      api.get('/api/orders', {
        page: page.value,
        limit: limit.value,
        search: filters.value.search,
        status: filters.value.status,
        risk: filters.value.risk,
        district: filters.value.district,
        sort: filters.value.sort,
      }),
      api.get('/api/orders/stats'),
    ]);
    orders.value = res.orders || [];
    total.value = res.total || 0;
    stats.value = st;
  } catch (err) {
    error.value = err.message;
  } finally {
    loading.value = false;
  }
}

let debounce;
watch(filters, () => {
  clearTimeout(debounce);
  debounce = setTimeout(() => {
    page.value = 1;
    syncQuery();
    load();
  }, 320);
}, { deep: true });

watch(page, load);

function syncQuery() {
  const q = {};
  for (const [k, v] of Object.entries(filters.value)) if (v) q[k] = v;
  router.replace({ query: q });
}

async function createOrder() {
  createError.value = '';
  const f = form.value;
  if (!f.customer_name || !f.address) {
    createError.value = 'Customer name and address are required.';
    return;
  }
  creating.value = true;
  try {
    const payload = {
      ...f,
      latitude: f.latitude === '' ? undefined : Number(f.latitude),
      longitude: f.longitude === '' ? undefined : Number(f.longitude),
      items_count: Number(f.items_count) || 1,
      promised_at: f.promised_at ? `${f.promised_at}:00` : undefined,
    };
    const res = await api.post('/api/orders', payload);
    toasts.success(`Order ${res.order.reference || '#' + res.order.id} created`);
    showCreate.value = false;
    form.value = blankForm();
    page.value = 1;
    await load();
  } catch (err) {
    createError.value = err.message;
  } finally {
    creating.value = false;
  }
}

async function quickStatus(o, status) {
  try {
    await api.post(`/api/orders/${o.id}/status`, { status });
    toasts.success(`${o.reference || '#' + o.id} → ${STATUS_LABEL[status] || status}`);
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
        <div class="eyebrow">Module 2 · Order management</div>
        <h1>Orders</h1>
        <p class="lede">
          Create, track and update delivery orders. Status moves follow a controlled workflow —
          <span class="mono tiny">pending → scheduled → in_progress → delivered</span>.
        </p>
      </div>
      <button class="btn primary" @click="showCreate = true">＋ New order</button>
    </div>

    <div v-if="stats" class="grid kpi mb-3">
      <div class="card kpi is-navy">
        <div class="label">Total orders</div>
        <div class="value mono">{{ fmtInt(stats.total) }}</div>
        <div class="delta muted">in this workspace</div>
      </div>
      <div class="card kpi is-green">
        <div class="label">Delivered</div>
        <div class="value mono">{{ fmtInt(stats.by_status?.delivered) }}</div>
        <div class="delta muted">{{ stats.on_time_pct }}% on time</div>
      </div>
      <div class="card kpi is-red">
        <div class="label">Delayed</div>
        <div class="value mono">{{ fmtInt(stats.by_status?.delayed) }}</div>
        <div class="delta muted">{{ stats.delay_rate_pct }}% of volume</div>
      </div>
      <div class="card kpi is-amber">
        <div class="label">In progress</div>
        <div class="value mono">{{ fmtInt((stats.by_status?.in_progress || 0) + (stats.by_status?.scheduled || 0)) }}</div>
        <div class="delta muted">scheduled + active</div>
      </div>
    </div>

    <div class="card mb-3" style="padding: 14px 16px">
      <div class="row wrap" style="gap: 10px">
        <input
          v-model="filters.search"
          class="input"
          style="width: 250px"
          placeholder="Search reference, customer, address…"
        />
        <select v-model="filters.status" class="select" style="width: 160px">
          <option value="">All statuses</option>
          <option v-for="(label, key) in STATUS_LABEL" :key="key" :value="key">{{ label }}</option>
        </select>
        <select v-model="filters.risk" class="select" style="width: 150px">
          <option value="">All risk levels</option>
          <option value="low">Low risk</option>
          <option value="medium">Medium risk</option>
          <option value="high">High risk</option>
        </select>
        <select v-model="filters.district" class="select" style="width: 155px">
          <option value="">All districts</option>
          <option v-for="d in districts" :key="d" :value="d">{{ d }}</option>
        </select>
        <select v-model="filters.sort" class="select" style="width: 175px">
          <option value="newest">Newest first</option>
          <option value="oldest">Oldest first</option>
          <option value="promised">Promised time</option>
          <option value="distance">Distance from depot</option>
          <option value="risk">Highest risk</option>
        </select>
        <div class="spacer"></div>
        <span class="tiny muted mono">{{ fmtInt(total) }} results</span>
      </div>
    </div>

    <div v-if="error" class="alert error mb-2">{{ error }}</div>
    <LoadingBlock v-if="loading" label="Loading orders…" />
    <EmptyState
      v-else-if="!orders.length"
      glyph="package"
      title="No orders match these filters"
      message="Try clearing the filters, or create a new order to get started."
    />

    <div v-else class="card">
      <div class="table-wrap">
        <table class="data">
          <thead>
            <tr>
              <th>Reference</th>
              <th>Customer</th>
              <th>Address</th>
              <th>Promised</th>
              <th class="right">Distance</th>
              <th>Risk</th>
              <th>Status</th>
              <th class="right">Actions</th>
            </tr>
          </thead>
          <tbody>
            <tr v-for="o in orders" :key="o.id" class="clickable" @click="router.push(`/orders/${o.id}`)">
              <td>
                <div class="cell-title mono">{{ o.reference || `#${o.id}` }}</div>
                <div class="cell-sub">{{ fmtDate(o.order_date) }}</div>
              </td>
              <td>
                <div class="cell-title">{{ o.customer_name }}</div>
                <div class="cell-sub">{{ o.customer_phone || '—' }}</div>
              </td>
              <td>
                <div style="max-width: 230px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap">{{ o.address }}</div>
                <div class="cell-sub">{{ o.district }}</div>
              </td>
              <td class="nowrap">{{ o.promised_at ? o.promised_at.slice(11, 16) : '—' }}</td>
              <td class="right mono">{{ o.distance_km != null ? fmt1(o.distance_km) + ' km' : '—' }}</td>
              <td>
                <span v-if="o.risk_level" class="badge" :class="o.risk_level">{{ o.risk_level }}</span>
                <span v-else class="muted tiny">—</span>
              </td>
              <td><span class="badge" :class="statusClass(o.status)">{{ o.status }}</span></td>
              <td class="right" @click.stop>
                <div class="row" style="gap: 6px; justify-content: flex-end">
                  <button
                    v-if="o.status === 'pending'"
                    class="btn sm"
                    title="Schedule this order"
                    @click="quickStatus(o, 'scheduled')"
                  >Schedule</button>
                  <button
                    v-if="o.status === 'scheduled'"
                    class="btn sm"
                    title="Start delivery"
                    @click="quickStatus(o, 'in_progress')"
                  >Start</button>
                  <button
                    v-if="o.status === 'in_progress'"
                    class="btn sm primary"
                    title="Mark delivered"
                    @click="quickStatus(o, 'delivered')"
                  >Deliver</button>
                  <button class="btn sm ghost" @click="router.push(`/orders/${o.id}`)">Open</button>
                </div>
              </td>
            </tr>
          </tbody>
        </table>
      </div>

      <div class="row between" style="padding: 14px 18px; border-top: 1px solid var(--border)">
        <span class="tiny muted">
          Page {{ page }} of {{ pages }} · {{ fmtInt(total) }} orders
        </span>
        <div class="row" style="gap: 8px">
          <button class="btn sm" :disabled="page <= 1" @click="page--"><AppIcon name="chevron-left" :size="14" /> Prev</button>
          <button class="btn sm" :disabled="page >= pages" @click="page++">Next <AppIcon name="chevron-right" :size="14" /></button>
        </div>
      </div>
    </div>

    <!-- create modal -->
    <ModalDialog v-if="showCreate" title="Create a new order" :busy="creating" @close="showCreate = false">
      <div v-if="createError" class="alert error mb-2">{{ createError }}</div>
      <form class="col" style="gap: 14px" @submit.prevent="createOrder">
        <div class="form-grid">
          <div class="field">
            <label>Customer name *</label>
            <input v-model="form.customer_name" class="input" placeholder="Ameni Gharbi" />
          </div>
          <div class="field">
            <label>Phone</label>
            <input v-model="form.customer_phone" class="input" placeholder="+216 20 000 000" />
          </div>
        </div>
        <div class="field">
          <label>Delivery address *</label>
          <input v-model="form.address" class="input" placeholder="14 Rue Ibn Khaldoun, Ariana" />
        </div>
        <div class="form-grid">
          <div class="field">
            <label>District</label>
            <select v-model="form.district" class="select">
              <option value="">Select district</option>
              <option v-for="d in districts" :key="d" :value="d">{{ d }}</option>
            </select>
          </div>
          <div class="field">
            <label>Order date</label>
            <input v-model="form.order_date" class="input" type="date" />
          </div>
        </div>
        <div class="form-grid">
          <div class="field">
            <label>Latitude</label>
            <input v-model="form.latitude" class="input" placeholder="36.8625" />
            <span class="hint">Optional — used for precise routing</span>
          </div>
          <div class="field">
            <label>Longitude</label>
            <input v-model="form.longitude" class="input" placeholder="10.1956" />
          </div>
        </div>
        <div class="form-grid">
          <div class="field">
            <label>Promised delivery time</label>
            <input v-model="form.promised_at" class="input" type="datetime-local" />
          </div>
          <div class="field">
            <label>Priority</label>
            <select v-model="form.priority" class="select">
              <option value="low">Low</option>
              <option value="normal">Normal</option>
              <option value="high">High</option>
              <option value="urgent">Urgent</option>
            </select>
          </div>
        </div>
        <div class="form-grid">
          <div class="field">
            <label>Items count</label>
            <input v-model="form.items_count" class="input" type="number" min="1" />
          </div>
          <div class="field">
            <label>Service type</label>
            <select v-model="form.service_type" class="select">
              <option value="same_day">Same day</option>
              <option value="next_day">Next day</option>
              <option value="express">Express</option>
              <option value="standard">Standard</option>
            </select>
          </div>
        </div>
        <div class="field">
          <label>Notes</label>
          <textarea v-model="form.notes" class="textarea" placeholder="Gate code, preferred window…"></textarea>
        </div>
      </form>
      <template #footer>
        <button class="btn" :disabled="creating" @click="showCreate = false">Cancel</button>
        <button class="btn primary" :disabled="creating" @click="createOrder">
          <span v-if="creating" class="spinner sm" style="border-top-color: #fff"></span>
          {{ creating ? 'Creating…' : 'Create order' }}
        </button>
      </template>
    </ModalDialog>
  </div>
</template>
