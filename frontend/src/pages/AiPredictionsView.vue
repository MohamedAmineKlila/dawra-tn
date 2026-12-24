<script setup>
// avoid-ai-design-ignore-file: K7
// K7: focus styles are global in styles/main.css. SD4d: the 'word · word' separator is the signature label style.

import { ref, computed, onMounted } from 'vue';
import { useRouter } from 'vue-router';
import api from '../lib/api.js';
import { useToastStore } from '../stores/toast.js';
import LoadingBlock from '../components/LoadingBlock.vue';
import EmptyState from '../components/EmptyState.vue';
import BaseChart from '../components/BaseChart.vue';
import AppIcon from '../components/AppIcon.vue';
import { fmtPct, fmt1, fmtDateTime, statusClass } from '../lib/format.js';

const router = useRouter();
const toasts = useToastStore();

const loading = ref(true);
const error = ref('');
const status = ref(null);
const predictions = ref([]);
const insights = ref(null);
const model = ref(null);

const tab = ref('predict');
const predicting = ref(false);
const result = ref(null);
const form = ref({
  district: 'Tunis',
  distance_km: 8,
  day_of_week: 'Friday',
  hour_of_day: 12,
  items_count: 3,
  vehicle_type: 'motorcycle',
  traffic_level: 'medium',
  weather: 'clear',
  service_type: 'same_day',
  priority: 'normal',
});

const isLive = computed(() => status.value?.reachable === true);

async function load() {
  loading.value = true;
  error.value = '';
  try {
    const [st, preds, ins] = await Promise.all([
      api.get('/api/predictions/status'),
      api.get('/api/predictions', { limit: 40 }),
      api.get('/api/predictions/insights'),
    ]);
    status.value = st;
    model.value = st.model || null;
    predictions.value = preds.predictions || [];
    insights.value = ins;
  } catch (err) {
    error.value = err.message;
  } finally {
    loading.value = false;
  }
}

async function predictNow() {
  predicting.value = true;
  result.value = null;
  try {
    const res = await api.post('/api/predictions/predict', {
      ...form.value,
      distance_km: Number(form.value.distance_km),
      hour_of_day: Number(form.value.hour_of_day),
      items_count: Number(form.value.items_count),
    });
    result.value = res;
    const preds = await api.get('/api/predictions', { limit: 40 });
    predictions.value = preds.predictions || [];
  } catch (err) {
    toasts.error(err.message);
  } finally {
    predicting.value = false;
  }
}

async function predictOrder(o) {
  try {
    const res = await api.post('/api/predictions/predict', { order_id: o.id });
    toasts.success(`${o.order_number}: ${res.prediction.risk_level} risk`);
    const preds = await api.get('/api/predictions', { limit: 40 });
    predictions.value = preds.predictions || [];
  } catch (err) {
    toasts.error(err.message);
  }
}

async function backfill() {
  try {
    const res = await api.post('/api/predictions/backfill');
    toasts.success(res.message || `Processed ${res.processed} orders`);
    await load();
  } catch (err) {
    toasts.error(err.message);
  }
}

const districtChart = computed(() => {
  const rows = insights.value?.riskByDistrict || [];
  return {
    labels: rows.map((r) => r.district),
    datasets: [
      { label: 'Avg delay probability %', data: rows.map((r) => Math.round((r.avg_probability ?? 0) * 100)), backgroundColor: '#0EA5A4' },
      { label: 'Delayed share %', data: rows.map((r) => Math.round(r.delay_rate_pct ?? 0)), backgroundColor: '#F59E0B' },
    ],
  };
});

const hourChart = computed(() => {
  const rows = insights.value?.riskByHour || [];
  return {
    labels: rows.map((r) => `${r.hour}:00`),
    datasets: [{ label: 'Avg delay probability %', data: rows.map((r) => Math.round((r.avg_probability ?? 0) * 100)), borderColor: '#0B2545', backgroundColor: '#0B2545', fill: true }],
  };
});

const distanceChart = computed(() => {
  const rows = insights.value?.riskByDistance || [];
  return {
    labels: rows.map((r) => r.bucket || r.label),
    datasets: [{ label: 'Predictions', data: rows.map((r) => r.count), backgroundColor: '#3B82F6' }],
  };
});

const modelMetrics = computed(() => {
  const m = model.value;
  if (!m) return [];
  const metrics = m.metrics || m.evaluation || {};
  return Object.entries(metrics)
    .filter(([, v]) => typeof v === 'number')
    .slice(0, 6)
    .map(([k, v]) => ({ k: k.replace(/_/g, ' '), v: Math.round(v * 1000) / 1000 }));
});

const riskTone = (r) => (r === 'high' ? 'high' : r === 'medium' ? 'medium' : 'low');

onMounted(load);
</script>

<template>
  <div>
    <div class="page-head">
      <div>
        <div class="eyebrow">Module 4 · AI delay prediction</div>
        <h1>AI Predictions</h1>
        <p class="lede">
          A scikit-learn model trained on historical delivery records estimates the probability that a
          delivery will be late, and explains which factors drove the score. Every result states
          whether it came from the live model or the offline fallback.
        </p>
      </div>
      <div class="row" style="gap: 10px">
        <button class="btn" @click="load"><AppIcon name="refresh" :size="14" /> Refresh</button>
        <button v-if="isLive" class="btn primary" @click="backfill"><AppIcon name="pulse" :size="15" /> Backfill predictions</button>
      </div>
    </div>

    <!-- service status -->
    <div v-if="status" class="card mb-3" style="padding: 16px 20px">
      <div class="row wrap" style="gap: 26px">
        <div class="row" style="gap: 12px">
          <span
            class="avatar"
            style="width: 40px; height: 40px; border-radius: 12px; font-size: 17px"
            :style="{ background: isLive ? '#22C55E' : '#F59E0B' }"
          ><AppIcon :name="isLive ? 'check' : 'alert'" :size="13" :weight="2.4" /></span>
          <div>
            <strong>{{ isLive ? 'Live ML service connected' : 'ML service offline — fallback heuristic active' }}</strong>
            <div class="tiny muted" style="margin-top: 3px">{{ status.notice }}</div>
          </div>
        </div>
        <div class="spacer"></div>
        <div class="stat-inline">
          <div class="s"><div class="k">Endpoint</div><div class="v mono" style="font-size: 13px">{{ status.service_url }}</div></div>
          <div class="s"><div class="k">Mode</div><div class="v mono" style="font-size: 13px">{{ status.mode }}</div></div>
          <div v-if="model?.name" class="s"><div class="k">Model</div><div class="v" style="font-size: 14px">{{ model.name }}</div></div>
        </div>
      </div>

      <div v-if="modelMetrics.length" class="row wrap mt-2" style="gap: 12px">
        <span v-for="m in modelMetrics" :key="m.k" class="badge plain" style="background: var(--bg-alt)">
          {{ m.k }}: <b class="mono" style="margin-left: 4px">{{ m.v }}</b>
        </span>
        <span v-if="model?.trained_at" class="tiny muted">trained {{ fmtDateTime(model.trained_at) }}</span>
      </div>
    </div>

    <div class="tabs mb-3">
      <button class="tab" :class="{ active: tab === 'predict' }" @click="tab = 'predict'">What-if predictor</button>
      <button class="tab" :class="{ active: tab === 'insights' }" @click="tab = 'insights'">Risk insights</button>
      <button class="tab" :class="{ active: tab === 'history' }" @click="tab = 'history'">Prediction log ({{ predictions.length }})</button>
    </div>

    <div v-if="error" class="alert error mb-2">{{ error }}</div>
    <LoadingBlock v-if="loading" label="Loading model status…" />

    <!-- ================= WHAT-IF ================= -->
    <template v-else-if="tab === 'predict'">
      <div class="grid sidebar-right">
        <div class="card">
          <div class="card-head"><h3>Predict a delivery</h3></div>
          <div class="card-body">
            <form class="form-grid" style="gap: 14px" @submit.prevent="predictNow">
              <div class="field">
                <label>District</label>
                <select v-model="form.district" class="select">
                  <option v-for="d in ['Tunis','Ariana','Ben Arous','Manouba','Radès','Ben Salem','Ettadhamen','Megrine','La Marsa','Carthage','Le Bardo','Ennasr']" :key="d" :value="d">{{ d }}</option>
                </select>
              </div>
              <div class="field">
                <label>Distance (km)</label>
                <input v-model="form.distance_km" class="input" type="number" min="0" max="200" step="0.5" />
              </div>
              <div class="field">
                <label>Day of week</label>
                <select v-model="form.day_of_week" class="select">
                  <option v-for="d in ['Monday','Tuesday','Wednesday','Thursday','Friday','Saturday','Sunday']" :key="d" :value="d">{{ d }}</option>
                </select>
              </div>
              <div class="field">
                <label>Hour of day ({{ form.hour_of_day }}:00)</label>
                <input v-model="form.hour_of_day" class="input" type="range" min="0" max="23" style="padding: 6px 0" />
              </div>
              <div class="field">
                <label>Items count</label>
                <input v-model="form.items_count" class="input" type="number" min="1" max="100" />
              </div>
              <div class="field">
                <label>Vehicle</label>
                <select v-model="form.vehicle_type" class="select">
                  <option value="motorcycle">Motorcycle</option>
                  <option value="car">Car</option>
                  <option value="van">Van</option>
                  <option value="bike">Bicycle</option>
                </select>
              </div>
              <div class="field">
                <label>Traffic level</label>
                <select v-model="form.traffic_level" class="select">
                  <option value="low">Low</option>
                  <option value="medium">Medium</option>
                  <option value="high">High</option>
                </select>
              </div>
              <div class="field">
                <label>Weather</label>
                <select v-model="form.weather" class="select">
                  <option value="clear">Clear</option>
                  <option value="cloudy">Cloudy</option>
                  <option value="rain">Rain</option>
                  <option value="storm">Storm</option>
                </select>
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
              <div class="field" style="justify-content: flex-end">
                <label>&nbsp;</label>
                <button class="btn primary" type="submit" :disabled="predicting">
                  <span v-if="predicting" class="spinner sm" style="border-top-color: #fff"></span>
                  {{ predicting ? 'Predicting…' : 'Predict delay risk' }}
                </button>
              </div>
            </form>

            <div v-if="result" class="mt-3">
              <hr class="divider" />
              <div class="row wrap" style="gap: 30px">
                <div>
                  <div class="tiny muted" style="text-transform: uppercase; font-weight: 700; letter-spacing: 0.07em">Delay probability</div>
                  <div
                    class="mono"
                    style="font-size: 42px; font-weight: 800; letter-spacing: -0.03em"
                    :style="{ color: result.prediction.risk_level === 'high' ? 'var(--red-600)' : result.prediction.risk_level === 'medium' ? 'var(--amber-600)' : 'var(--green-600)' }"
                  >
                    {{ fmtPct((result.prediction.delay_probability ?? 0) * 100) }}
                  </div>
                </div>
                <div>
                  <div class="tiny muted" style="text-transform: uppercase; font-weight: 700; letter-spacing: 0.07em">Risk band</div>
                  <div class="mt-1"><span class="badge" :class="riskTone(result.prediction.risk_level)" style="font-size: 13px; padding: 7px 14px">{{ result.prediction.risk_level }}</span></div>
                </div>
                <div>
                  <div class="tiny muted" style="text-transform: uppercase; font-weight: 700; letter-spacing: 0.07em">Est. duration</div>
                  <div class="mono" style="font-size: 26px; font-weight: 800">{{ fmt1(result.prediction.estimated_duration_min) }} min</div>
                </div>
                <div>
                  <div class="tiny muted" style="text-transform: uppercase; font-weight: 700; letter-spacing: 0.07em">Source</div>
                  <div class="mt-1">
                    <span class="badge plain" :class="result.prediction.source === 'ai_service' ? 'low' : 'scheduled'">
                      {{ result.prediction.source === 'ai_service' ? 'Live model' : 'Fallback heuristic' }}
                    </span>
                  </div>
                </div>
              </div>

              <div v-if="(result.prediction.explanation || []).length" class="mt-3">
                <div class="tiny muted mb-1" style="text-transform: uppercase; font-weight: 700; letter-spacing: 0.07em">Feature contributions</div>
                <div class="col" style="gap: 8px">
                  <div v-for="(e, i) in result.prediction.explanation.slice(0, 6)" :key="i" class="row" style="gap: 10px">
                    <span class="tiny" style="width: 175px; font-weight: 600">{{ e.feature }}</span>
                    <div style="flex: 1; height: 10px; background: var(--bg-alt); border-radius: 99px; overflow: hidden; position: relative">
                      <span
                        style="position: absolute; top: 0; bottom: 0; border-radius: 99px"
                        :style="{
                          left: (e.contribution ?? e.weight ?? 0) >= 0 ? '50%' : `${50 - Math.min(50, Math.abs(e.contribution ?? e.weight ?? 0) * 250)}%`,
                          width: `${Math.min(50, Math.abs(e.contribution ?? e.weight ?? 0) * 250)}%`,
                          background: (e.contribution ?? e.weight ?? 0) >= 0 ? '#EF4444' : '#22C55E',
                        }"
                      ></span>
                      <span style="position: absolute; left: 50%; top: -2px; bottom: -2px; width: 1px; background: var(--border-strong)"></span>
                    </div>
                    <span class="tiny mono muted" style="width: 66px; text-align: right">
                      {{ Math.round((e.contribution ?? e.weight ?? 0) * 1000) / 1000 }}
                    </span>
                  </div>
                </div>
              </div>

              <div v-if="(result.prediction.top_reasons || []).length" class="mt-3">
                <div class="tiny muted mb-1" style="text-transform: uppercase; font-weight: 700; letter-spacing: 0.07em">In plain language</div>
                <ul style="margin: 0; padding-left: 18px; display: grid; gap: 6px; font-size: 13.5px; color: var(--text-2)">
                  <li v-for="(r, i) in result.prediction.top_reasons" :key="i">{{ r }}</li>
                </ul>
              </div>

              <div class="alert mt-3" :class="result.prediction.source === 'ai_service' ? 'info' : 'warn'">
                <AppIcon :name="result.prediction.source === 'ai_service' ? 'info' : 'alert'" :size="16" />
                <div>{{ result.disclaimer }}</div>
              </div>
            </div>
          </div>
        </div>

        <div class="col" style="gap: 18px">
          <div class="card pad">
            <div class="eyebrow">Risk thresholds</div>
            <div class="col mt-2" style="gap: 8px">
              <div class="row between tiny"><span>Low</span><span class="mono">&lt; 35%</span></div>
              <div class="progress"><span style="width: 35%; background: var(--green-500)"></span></div>
              <div class="row between tiny"><span>Medium</span><span class="mono">35–65%</span></div>
              <div class="progress amber"><span style="width: 30%; margin-left: 35%; background: var(--amber-500)"></span></div>
              <div class="row between tiny"><span>High</span><span class="mono">≥ 65%</span></div>
              <div class="progress red"><span style="width: 35%; margin-left: 65%; background: var(--red-500)"></span></div>
            </div>
            <p class="tiny muted mt-2" style="line-height: 1.6">
              Thresholds are fixed configuration values, documented in the Model Report — not tuned on
              live business outcomes.
            </p>
          </div>

          <div class="card pad">
            <div class="eyebrow">Honest limits</div>
            <ul class="tiny subtle" style="margin: 10px 0 0; padding-left: 17px; line-height: 1.85">
              <li>Trained on the historical delivery dataset; new records are imported through Historical Data.</li>
              <li>Top models score within noise of each other at this evaluation size.</li>
              <li>Explanations come from a linear surrogate fitted to the model outputs.</li>
              <li>Decision support only — dispatchers stay in the loop.</li>
            </ul>
          </div>
        </div>
      </div>
    </template>

    <!-- ================= INSIGHTS ================= -->
    <template v-else-if="tab === 'insights'">
      <div class="grid two">
        <div class="card">
          <div class="card-head"><h3>Risk by district</h3></div>
          <div class="card-body">
            <BaseChart type="bar" :labels="districtChart.labels" :datasets="districtChart.datasets" :height="280" />
          </div>
        </div>
        <div class="card">
          <div class="card-head"><h3>Risk by hour of day</h3></div>
          <div class="card-body">
            <BaseChart type="line" :labels="hourChart.labels" :datasets="hourChart.datasets" :height="280" />
          </div>
        </div>
      </div>
      <div class="card mt-3">
        <div class="card-head"><h3>Predictions by distance bucket</h3></div>
        <div class="card-body">
          <BaseChart type="bar" :labels="distanceChart.labels" :datasets="distanceChart.datasets" :height="230" :legend="false" />
        </div>
      </div>
      <div class="alert info mt-3">
        <AppIcon name="info" :size="16" />
        <div>
          Insights aggregate stored predictions for this workspace. They describe what the model has
          been asked, not audited real-world outcomes.
        </div>
      </div>
    </template>

    <!-- ================= LOG ================= -->
    <template v-else>
      <EmptyState v-if="!predictions.length" glyph="pulse" title="No predictions stored yet" message="Run a what-if prediction or backfill your orders." />
      <div v-else class="card">
        <div class="table-wrap">
          <table class="data">
            <thead>
              <tr>
                <th>Order</th>
                <th>Customer</th>
                <th class="right">Probability</th>
                <th>Risk</th>
                <th class="right">Est. duration</th>
                <th>Source</th>
                <th>Created</th>
                <th class="right"></th>
              </tr>
            </thead>
            <tbody>
              <tr v-for="p in predictions" :key="p.id">
                <td>
                  <div class="cell-title mono">{{ p.order_number || '—' }}</div>
                  <div class="cell-sub">{{ p.district || 'ad-hoc' }}</div>
                </td>
                <td>{{ p.customer_name || 'ad-hoc' }}</td>
                <td class="right mono" style="font-weight: 700">{{ fmtPct((p.delay_probability ?? 0) * 100) }}</td>
                <td><span class="badge" :class="riskTone(p.risk_level)">{{ p.risk_level }}</span></td>
                <td class="right mono">{{ p.estimated_duration_min ? fmt1(p.estimated_duration_min) + ' min' : '—' }}</td>
                <td>
                  <span class="badge plain" :class="p.source === 'ai_service' ? 'low' : 'scheduled'">
                    {{ p.source === 'ai_service' ? 'model' : 'fallback' }}
                  </span>
                </td>
                <td class="tiny muted nowrap">{{ fmtDateTime(p.created_at) }}</td>
                <td class="right">
                  <button v-if="p.order_id" class="btn sm ghost" @click="router.push(`/orders/${p.order_id}`)">Open</button>
                </td>
              </tr>
            </tbody>
          </table>
        </div>
      </div>
    </template>
  </div>
</template>
