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
import KpiCard from '../components/KpiCard.vue';
import AppIcon from '../components/AppIcon.vue';
import { fmt1, fmtInt, statusClass } from '../lib/format.js';

const router = useRouter();
const toasts = useToastStore();
const auth = useAuthStore();

const loading = ref(true);
const optimizing = ref(false);
const error = ref('');
const candidates = ref([]);
const selected = ref([]);
const result = ref(null);
const routes = ref([]);
const benchmarking = ref(false);
const benchmark = ref(null);
const tab = ref('build');
const method = ref('auto');
const routeDate = ref(new Date().toISOString().slice(0, 10));

const canOptimize = computed(() => auth.canManage);

const selectedSet = computed(() => new Set(selected.value));

const comparison = computed(() => result.value?.comparison || null);

const stopsForMap = computed(() =>
  (result.value?.stops || []).map((s) => ({
    lat: s.lat,
    lng: s.lng,
    label: s.label,
    kind: 'stop',
  }))
);

const originForMap = computed(() =>
  result.value?.origin ? { lat: result.value.origin.lat, lng: result.value.origin.lng, label: result.value.origin.label } : null
);

const algRows = computed(() => {
  const c = result.value?.algorithms || [];
  return c.map((a) => ({
    ...a,
    isBest: a.method === result.value?.method_used || a.method === result.value?.optimization?.method,
  }));
});

async function load() {
  loading.value = true;
  error.value = '';
  try {
    const [cand, rts] = await Promise.all([
      api.get('/api/routes/candidates'),
      api.get('/api/routes', { limit: 12 }),
    ]);
    candidates.value = cand.candidates || [];
    routes.value = rts.routes || [];
  } catch (err) {
    error.value = err.message;
  } finally {
    loading.value = false;
  }
}

function toggle(c) {
  const i = selected.value.indexOf(c.id);
  if (i >= 0) selected.value.splice(i, 1);
  else selected.value.push(c.id);
}

function clearSelection() {
  selected.value = [];
}

function selectFirst(n) {
  selected.value = candidates.value.filter((c) => c.latitude).slice(0, n).map((c) => c.id);
}

async function optimize() {
  if (!selected.value.length) {
    toasts.warn('Select at least one stop first');
    return;
  }
  optimizing.value = true;
  error.value = '';
  try {
    const res = await api.post('/api/routes/optimize', {
      route_date: routeDate.value,
      origin: { lat: 36.8065, lng: 10.1815, label: 'Main depot (Tunis)' },
      stops: selected.value.map((id) => ({ order_id: id })),
      method: method.value,
      persist: true,
    });
    result.value = res;
    toasts.success(`Route optimised — ${fmt1(res.comparison.distance_saved_km)} km saved (${res.comparison.distance_reduction_pct}%)`);
    tab.value = 'result';
    const rts = await api.get('/api/routes', { limit: 12 });
    routes.value = rts.routes || [];
  } catch (err) {
    error.value = err.message;
    toasts.error(err.message);
  } finally {
    optimizing.value = false;
  }
}

async function preview() {
  if (!selected.value.length) {
    toasts.warn('Select at least one stop first');
    return;
  }
  optimizing.value = true;
  try {
    const res = await api.post('/api/routes/optimize', {
      stops: selected.value.map((id) => ({ order_id: id })),
      method: method.value,
      persist: false,
    });
    result.value = res;
    tab.value = 'result';
  } catch (err) {
    toasts.error(err.message);
  } finally {
    optimizing.value = false;
  }
}

async function runBenchmark() {
  benchmarking.value = true;
  try {
    benchmark.value = await api.post('/api/routes/benchmark', { stops: 3, rounds: 8 });
  } catch (err) {
    toasts.error(err.message);
  } finally {
    benchmarking.value = false;
  }
}

async function openRoute(r) {
  try {
    const res = await api.get(`/api/routes/${r.id}`);
    result.value = {
      route: res.route,
      stops: res.stops.map((s, i) => ({
        order: s.stop_sequence,
        original_order: s.original_sequence,
        order_id: s.order_id,
        label: s.stop_label,
        district: s.district,
        lat: s.latitude,
        lng: s.longitude,
        promised_at: s.promised_at,
        leg_distance_km: s.leg_distance_km,
        leg_duration_min: s.leg_duration_min,
        cum_distance_km: s.cum_distance_km,
        cum_duration_min: s.cum_duration_min,
        stop_status: s.stop_status,
        id: s.id,
        route_id: s.route_id,
      })),
      origin: { lat: res.route.origin_latitude, lng: res.route.origin_longitude, label: res.route.origin_label },
      comparison: {
        original_distance_km: res.route.original_distance_km,
        optimized_distance_km: res.route.optimized_distance_km,
        distance_saved_km: res.route.distance_saved_km,
        distance_reduction_pct: res.route.distance_reduction_pct,
        time_saved_min: res.route.estimated_savings_min,
      },
      method_used: res.route.optimization_method,
      algorithms: [],
      persisted: true,
    };
    tab.value = 'result';
  } catch (err) {
    toasts.error(err.message);
  }
}

async function updateStop(stop, status) {
  try {
    await api.patch(`/api/routes/${stop.route_id}/stops/${stop.id}`, { status });
    stop.stop_status = status;
    toasts.success(`Stop → ${status}`);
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
        <div class="eyebrow">Module 5 · Route optimization</div>
        <h1>Route Optimizer</h1>
        <p class="lede">
          Pick 2–3 (up to 12) delivery stops and let Dawra compare a manual sequence against
          nearest-neighbour, 2-opt and exhaustive brute force. Every algorithm's result is shown —
          no black boxes.
        </p>
      </div>
      <div class="row" style="gap: 10px">
        <button class="btn" :disabled="benchmarking" @click="runBenchmark">
          <span v-if="benchmarking" class="spinner sm"></span>
          Run benchmark
        </button>
      </div>
    </div>

    <div class="tabs mb-3">
      <button class="tab" :class="{ active: tab === 'build' }" @click="tab = 'build'">1 · Build a route</button>
      <button class="tab" :class="{ active: tab === 'result' }" :disabled="!result" @click="tab = 'result'">
        2 · Result &amp; comparison
      </button>
      <button class="tab" :class="{ active: tab === 'saved' }" @click="tab = 'saved'">3 · Saved routes ({{ routes.length }})</button>
    </div>

    <div v-if="error" class="alert error mb-2">{{ error }}</div>

    <!-- ================= BUILD ================= -->
    <template v-if="tab === 'build'">
      <LoadingBlock v-if="loading" label="Loading candidate stops…" />

      <template v-else>
        <div class="grid kpi mb-3">
          <div class="card kpi is-navy">
            <div class="label">Candidate stops</div>
            <div class="value mono">{{ fmtInt(candidates.length) }}</div>
            <div class="delta muted">open orders with coordinates</div>
          </div>
          <div class="card kpi" :class="selected.length >= 2 && selected.length <= 3 ? 'is-green' : 'is-amber'">
            <div class="label">Selected</div>
            <div class="value mono">{{ selected.length }}</div>
            <div class="delta muted">
              {{ selected.length < 2 ? 'pick at least 2 stops' : selected.length <= 3 ? 'ideal 2–3 stop route' : 'larger route — brute force may fall back to 2-opt' }}
            </div>
          </div>
          <div class="card kpi is-navy">
            <div class="label">Algorithms compared</div>
            <div class="value mono">4</div>
            <div class="delta muted">manual · NN · NN+2-opt · brute force</div>
          </div>
          <div class="card kpi is-amber">
            <div class="label">Mode</div>
            <div class="value" style="font-size: 21px">{{ auth.config?.maps?.mode === 'google' ? 'Google Maps' : 'Demo map' }}</div>
            <div class="delta muted">{{ auth.config?.maps?.mode === 'google' ? 'Routes API (New) road distances' : 'haversine + road factor model' }}</div>
          </div>
        </div>

        <div class="card mb-3" style="padding: 14px 16px">
          <div class="row wrap" style="gap: 10px">
            <label class="tiny muted" style="font-weight: 700">Route date</label>
            <input v-model="routeDate" class="input" type="date" style="width: 165px" />
            <label class="tiny muted" style="font-weight: 700">Method</label>
            <select v-model="method" class="select" style="width: 220px">
              <option value="auto">Auto (best available)</option>
              <option value="brute_force">Brute force (exact, ≤8 stops)</option>
              <option value="nearest_neighbor">Nearest neighbour</option>
              <option value="manual">Manual sequence (compare only)</option>
            </select>
            <div class="spacer"></div>
            <button class="btn sm" @click="selectFirst(3)">Select first 3</button>
            <button class="btn sm" :disabled="!selected.length" @click="clearSelection">Clear</button>
            <button class="btn sm" :disabled="!selected.length || optimizing" @click="preview">Preview only</button>
            <button class="btn primary" :disabled="!selected.length || optimizing || !canOptimize" @click="optimize">
              <span v-if="optimizing" class="spinner sm" style="border-top-color: #fff"></span>
              {{ optimizing ? 'Optimising…' : `Optimise ${selected.length} stop${selected.length === 1 ? '' : 's'}` }}
            </button>
          </div>
          <div v-if="!canOptimize" class="tiny muted mt-1">
            Route optimisation requires a manager or administrator account.
          </div>
        </div>

        <div class="grid sidebar-right">
          <div class="card">
            <div class="card-head">
              <h3>Candidate orders</h3>
              <span class="tiny muted">{{ selected.length }} selected</span>
            </div>
            <div class="table-wrap" style="max-height: 560px">
              <table class="data">
                <thead>
                  <tr>
                    <th style="width: 44px"></th>
                    <th>Order</th>
                    <th>Destination</th>
                    <th>Status</th>
                    <th class="right">From depot</th>
                    <th>Priority</th>
                  </tr>
                </thead>
                <tbody>
                  <tr
                    v-for="c in candidates"
                    :key="c.id"
                    class="clickable"
                    :style="selectedSet.has(c.id) ? { background: 'var(--teal-50)' } : {}"
                    @click="toggle(c)"
                  >
                    <td>
                      <input
                        type="checkbox"
                        :checked="selectedSet.has(c.id)"
                        style="width: 16px; height: 16px; accent-color: var(--teal-600); cursor: pointer"
                        @click.stop="toggle(c)"
                      />
                    </td>
                    <td>
                      <div class="cell-title mono">{{ c.order_number }}</div>
                      <div class="cell-sub">{{ c.customer_name }}</div>
                    </td>
                    <td>
                      <div style="max-width: 240px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap">{{ c.address }}</div>
                      <div class="cell-sub">{{ c.district }}</div>
                    </td>
                    <td><span class="badge" :class="statusClass(c.status)">{{ c.status }}</span></td>
                    <td class="right mono">{{ c.distance_km != null ? fmt1(c.distance_km) + ' km' : '—' }}</td>
                    <td>
                      <span class="badge" :class="{ urgent: c.priority === 'urgent', high_priority: c.priority === 'high' }">{{ c.priority }}</span>
                    </td>
                  </tr>
                  <tr v-if="!candidates.length">
                    <td colspan="6" class="center muted" style="padding: 30px">
                      No open orders with coordinates — create an order first.
                    </td>
                  </tr>
                </tbody>
              </table>
            </div>
          </div>

          <div class="col" style="gap: 18px">
            <MapView
              :route="[]"
              :markers="candidates.filter((c) => c.latitude).slice(0, 40).map((c) => ({ lat: c.latitude, lng: c.longitude, label: c.order_number, kind: 'scheduled' }))"
              :origin="{ lat: 36.8065, lng: 10.1815, label: 'Depot' }"
              :height="330"
            />
            <div class="card pad">
              <div class="eyebrow">How it works</div>
              <ol class="tiny subtle" style="margin: 10px 0 0; padding-left: 18px; line-height: 1.9">
                <li>Select the stops you want to combine.</li>
                <li>Dawra builds the manual (as-entered) sequence.</li>
                <li>Three algorithms race on the same distance model.</li>
                <li>The shortest valid route wins and is saved.</li>
              </ol>
            </div>
          </div>
        </div>
      </template>
    </template>

    <!-- ================= RESULT ================= -->
    <template v-else-if="tab === 'result'">
      <LoadingBlock v-if="optimizing" label="Running the optimiser…" />

      <template v-else-if="result">
        <div class="grid kpi mb-3">
          <KpiCard
            label="Distance before optimisation"
            :value="fmt1(comparison?.original_distance_km)"
            unit=" km"
            icon="package"
            tone="navy"
            hint="manual sequence as selected"
          />
          <KpiCard
            label="Distance after optimisation"
            :value="fmt1(comparison?.optimized_distance_km)"
            unit=" km"
            icon="check"
            tone="green"
            :hint="`method: ${result.method_used}`"
          />
          <KpiCard
            label="Distance saved"
            :value="fmt1(comparison?.distance_saved_km)"
            unit=" km"
            icon="route"
            tone="amber"
            :delta="comparison ? `${comparison.distance_reduction_pct}% reduction` : ''"
            delta-tone="up"
          />
          <KpiCard
            label="Est. time saved"
            :value="fmt1(comparison?.time_saved_min)"
            unit=" min"
            icon="clock"
            tone="navy"
            :hint="result?.distance_mode === 'google' ? 'from Google Routes drive times' : 'estimate from the road model'"
          />
        </div>

        <div v-if="result.notice" class="alert warn mb-3"><AppIcon name="alert" :size="16" /><div>{{ result.notice }}</div></div>
        <div v-else-if="result.route" class="alert success mb-3">
          <AppIcon name="check" :size="16" />
          <div>
            Route <strong>#{{ result.route.id }}</strong> saved with {{ result.stops.length }} stops
            ({{ result.route.optimization_method }}).
          </div>
        </div>
        <div v-else class="alert info mb-3">
          <AppIcon name="info" :size="16" />
          <div>Preview only — this sequence was not saved. Hit “Optimise &amp; save” to persist it.</div>
        </div>

        <div class="grid sidebar-right mb-3">
          <div class="card">
            <div class="card-head">
              <h3>Recommended stop sequence</h3>
              <span class="badge plain" :class="result.method_used === 'brute_force' ? 'low' : 'manager'">{{ result.method_used }}</span>
            </div>
            <div class="table-wrap">
              <table class="data">
                <thead>
                  <tr>
                    <th>#</th>
                    <th>Stop</th>
                    <th class="right">Leg</th>
                    <th class="right">Cumulative</th>
                    <th class="right">ETA (min)</th>
                    <th v-if="result.persisted">Status</th>
                  </tr>
                </thead>
                <tbody>
                  <tr v-for="s in result.stops" :key="s.order">
                    <td>
                      <span
                        class="avatar"
                        style="width: 26px; height: 26px; font-size: 12px; border-radius: 8px"
                        :style="{ background: '#0EA5A4' }"
                      >{{ s.order }}</span>
                    </td>
                    <td>
                      <div class="cell-title">{{ s.label }}</div>
                      <div class="cell-sub">
                        {{ s.district }}
                        <span v-if="s.original_order !== s.order" class="muted">· was #{{ s.original_order }}</span>
                      </div>
                    </td>
                    <td class="right mono">{{ fmt1(s.leg_distance_km) }} km</td>
                    <td class="right mono">{{ fmt1(s.cum_distance_km) }} km</td>
                    <td class="right mono">{{ fmt1(s.cum_duration_min) }}</td>
                    <td v-if="result.persisted">
                      <select
                        class="select"
                        style="padding: 5px 8px; font-size: 12.5px; width: 120px"
                        :value="s.stop_status || 'pending'"
                        @change="updateStop(s, $event.target.value)"
                      >
                        <option value="pending">Pending</option>
                        <option value="arrived">Arrived</option>
                        <option value="delivered">Delivered</option>
                        <option value="skipped">Skipped</option>
                      </select>
                    </td>
                  </tr>
                </tbody>
              </table>
            </div>
          </div>

          <div class="col" style="gap: 18px">
            <MapView :route="stopsForMap" :origin="originForMap" :height="330" />
            <div class="card pad">
              <div class="eyebrow">Savings disclaimer</div>
              <p class="tiny subtle mt-1" style="line-height: 1.7">
                {{ result?.distance_mode === 'google'
                  ? "Savings are computed from Google Routes API road distances and drive times against the sequence you selected."
                  : "Savings are computed from Dawra's haversine + road-factor distance model against the sequence you selected." }}
                They are <strong>estimates</strong>, not measured fuel or cost
                figures, and assume the same stops are served in a different order.
              </p>
            </div>
          </div>
        </div>

        <div class="card">
          <div class="card-head">
            <h3>Algorithm comparison (same stops, same distance model)</h3>
          </div>
          <div class="table-wrap">
            <table class="data">
              <thead>
                <tr>
                  <th>Algorithm</th>
                  <th>Description</th>
                  <th class="right">Total distance</th>
                  <th class="right">vs manual</th>
                  <th class="right">Time</th>
                </tr>
              </thead>
              <tbody>
                <tr v-for="a in algRows" :key="a.method" :style="a.isBest ? { background: 'var(--green-100)' } : {}">
                  <td>
                    <div class="row" style="gap: 8px">
                      <span class="badge" :class="a.isBest ? 'low' : 'pending'">{{ a.isBest ? 'best' : '—' }}</span>
                      <span class="cell-title" style="text-transform: capitalize">{{ a.method.replace(/_/g, ' ') }}</span>
                    </div>
                  </td>
                  <td class="tiny subtle" style="max-width: 380px">{{ a.description || a.note || '—' }}</td>
                  <td class="right mono">{{ fmt1(a.distanceKm) }} km</td>
                  <td class="right mono" :style="{ color: a.deltaVsManualKm > 0 ? 'var(--green-600)' : a.deltaVsManualKm < 0 ? 'var(--red-600)' : 'var(--text-3)' }">
                    {{ a.deltaVsManualKm > 0 ? '−' : a.deltaVsManualKm < 0 ? '+' : '' }}{{ fmt1(Math.abs(a.deltaVsManualKm || 0)) }} km
                  </td>
                  <td class="right mono">{{ fmt1(a.durationMin) }} min</td>
                </tr>
              </tbody>
            </table>
          </div>
          <div class="card-body" style="border-top: 1px solid var(--border)">
            <div class="tiny muted">
              Brute force evaluates every possible ordering (factorial growth) and is used exactly up to
              8 stops; beyond that Dawra falls back to nearest-neighbour + 2-opt and says so.
            </div>
          </div>
        </div>

        <div v-if="benchmark" class="card mt-3">
          <div class="card-head"><h3>Route benchmark (Pitstop 2 feasibility study)</h3></div>
          <div class="card-body">
            <div class="stat-inline mb-2">
              <div class="s"><div class="k">Rounds</div><div class="v mono">{{ benchmark.rounds }}</div></div>
              <div class="s"><div class="k">Stops / route</div><div class="v mono">{{ benchmark.stops_per_route }}</div></div>
              <div class="s"><div class="k">Manual avg</div><div class="v mono">{{ fmt1(benchmark.average_distance_km.manual) }} km</div></div>
              <div class="s"><div class="k">Brute force avg</div><div class="v mono">{{ fmt1(benchmark.average_distance_km.brute_force) }} km</div></div>
              <div class="s"><div class="k">Avg saving</div><div class="v mono" style="color: var(--green-600)">{{ benchmark.average_saving_vs_manual_pct }}%</div></div>
            </div>
            <div class="alert warn"><AppIcon name="alert" :size="16" /><div>{{ benchmark.note }}</div></div>
          </div>
        </div>

        <div class="row mt-3" style="gap: 10px">
          <button class="btn" @click="tab = 'build'"><AppIcon name="chevron-left" :size="14" /> Build another route</button>
          <button class="btn" @click="result = null">Clear result</button>
        </div>
      </template>

      <EmptyState v-else glyph="route" title="No result yet" message="Build a route in step 1 to see the optimisation comparison." />
    </template>

    <!-- ================= SAVED ================= -->
    <template v-else>
      <LoadingBlock v-if="loading" label="Loading saved routes…" />
      <EmptyState
        v-else-if="!routes.length"
        glyph="route"
        title="No saved routes yet"
        message="Optimise a route in step 1 and it will be stored here."
      />
      <div v-else class="card">
        <div class="table-wrap">
          <table class="data">
            <thead>
              <tr>
                <th>Route</th>
                <th>Date</th>
                <th>Method</th>
                <th class="right">Stops</th>
                <th class="right">Before</th>
                <th class="right">After</th>
                <th class="right">Saved</th>
                <th>Status</th>
                <th class="right"></th>
              </tr>
            </thead>
            <tbody>
              <tr v-for="r in routes" :key="r.id" class="clickable" @click="openRoute(r)">
                <td>
                  <div class="cell-title">#{{ r.id }} · {{ r.name }}</div>
                  <div class="cell-sub">{{ r.origin_label }}</div>
                </td>
                <td class="nowrap">{{ r.route_date }}</td>
                <td style="text-transform: capitalize">{{ (r.optimization_method || '—').replace(/_/g, ' ') }}</td>
                <td class="right mono">{{ r.stop_count }}<span class="muted row" style="display: inline-flex; gap: 4px; margin-left: 6px" v-if="r.delivered_count">({{ r.delivered_count }} <AppIcon name="check" :size="12" :weight="2.4" style="color: var(--green-600)" />)</span></td>
                <td class="right mono muted">{{ fmt1(r.original_distance_km) }} km</td>
                <td class="right mono">{{ fmt1(r.optimized_distance_km) }} km</td>
                <td class="right mono" style="color: var(--green-600); font-weight: 700">
                  {{ fmt1(r.distance_saved_km) }} km
                  <div class="tiny muted" style="font-weight: 400">{{ r.distance_reduction_pct }}%</div>
                </td>
                <td><span class="badge" :class="statusClass(r.status)">{{ r.status }}</span></td>
                <td class="right"><button class="btn sm ghost" @click.stop="openRoute(r)">Open</button></td>
              </tr>
            </tbody>
          </table>
        </div>
      </div>
    </template>
  </div>
</template>
