<script setup>
// avoid-ai-design-ignore-file: K7, SD4d
// K7: focus styles are global in styles/main.css. SD4d: the 'word · word' separator is the signature label style.

import { ref, computed, onMounted } from 'vue';
import api from '../lib/api.js';
import LoadingBlock from '../components/LoadingBlock.vue';
import BaseChart from '../components/BaseChart.vue';
import KpiCard from '../components/KpiCard.vue';
import AppIcon from '../components/AppIcon.vue';
import { fmt1, fmtInt, fmtPct, fmtMoney } from '../lib/format.js';

const loading = ref(true);
const error = ref('');
const overview = ref(null);
const kpis = ref(null);
const dataset = ref(null);
const days = ref(90);

async function load() {
  loading.value = true;
  error.value = '';
  try {
    const [o, k, d] = await Promise.all([
      api.get('/api/analytics/overview'),
      api.get('/api/analytics/kpis', { days: days.value }),
      api.get('/api/analytics/dataset'),
    ]);
    overview.value = o;
    kpis.value = k;
    dataset.value = d;
  } catch (err) {
    error.value = err.message;
  } finally {
    loading.value = false;
  }
}

const kpiCards = computed(() => {
  const s = overview.value?.success;
  if (!s) return [];
  return [
    { label: 'Success rate', value: fmtPct(s.success_rate_pct), icon: 'check', tone: 'green', hint: `${s.delivered} delivered of ${s.settled} settled` },
    { label: 'Delayed orders', value: fmtInt(s.delayed), icon: 'alert', tone: 'red', hint: `${fmtInt(s.cancelled)} cancelled · ${fmtInt(s.open)} open` },
    { label: 'Avg delivery duration', value: fmt1(overview.value?.duration?.avg), unit: ' min', icon: 'clock', tone: 'navy', hint: `range ${fmt1(overview.value?.duration?.min)}–${fmt1(overview.value?.duration?.max)} min` },
    { label: 'Total distance flown', value: fmt1(overview.value?.distance?.total), unit: ' km', icon: 'route', tone: 'amber', hint: `avg ${fmt1(overview.value?.distance?.avg)} km / order` },
  ];
});

const trendChart = computed(() => {
  const rows = kpis.value?.series || [];
  return {
    labels: rows.map((r) => r.date.slice(5)),
    datasets: [
      { label: 'Orders', data: rows.map((r) => r.orders), borderColor: '#0B2545', backgroundColor: '#0B2545', fill: true },
      { label: 'Delivered', data: rows.map((r) => r.delivered), borderColor: '#22C55E', backgroundColor: '#22C55E' },
      { label: 'Delayed', data: rows.map((r) => r.delayed), borderColor: '#EF4444', backgroundColor: '#EF4444' },
    ],
  };
});

const delayChart = computed(() => ({
  labels: (overview.value?.delayDistribution || []).map((r) => r.bucket),
  datasets: [{ data: (overview.value?.delayDistribution || []).map((r) => r.count), backgroundColor: ['#22C55E', '#F59E0B', '#F97316', '#EF4444', '#B91C1C'] }],
}));

const geoChart = computed(() => {
  const rows = (overview.value?.geographic || []).slice(0, 10);
  return {
    labels: rows.map((r) => r.district),
    datasets: [
      { label: 'Deliveries', data: rows.map((r) => r.count), backgroundColor: '#0EA5A4' },
      { label: 'Delayed', data: rows.map((r) => r.delayed), backgroundColor: '#EF4444' },
    ],
  };
});

const operatorChart = computed(() => {
  const rows = overview.value?.operators || [];
  return {
    labels: rows.map((r) => r.name),
    datasets: [
      { label: 'Delivered', data: rows.map((r) => r.delivered), backgroundColor: '#22C55E' },
      { label: 'Delayed', data: rows.map((r) => r.delayed), backgroundColor: '#EF4444' },
    ],
  };
});

const weekChart = computed(() => {
  const rows = overview.value?.overTime || [];
  return {
    labels: rows.map((r) => r.period),
    datasets: [
      { label: 'Total', data: rows.map((r) => r.total), borderColor: '#0B2545', backgroundColor: '#0B2545', fill: true },
      { label: 'Delivered', data: rows.map((r) => r.delivered), borderColor: '#22C55E', backgroundColor: '#22C55E' },
    ],
  };
});

const riskChart = computed(() => {
  const rows = overview.value?.riskVsOutcome || [];
  return {
    labels: rows.map((r) => `${r.risk_level} risk`),
    datasets: [
      { label: 'Predictions', data: rows.map((r) => r.predictions), backgroundColor: '#0EA5A4' },
      { label: 'Actually delayed', data: rows.map((r) => r.actually_delayed), backgroundColor: '#EF4444' },
    ],
  };
});

const durationChart = computed(() => ({
  labels: (dataset.value?.durationBuckets || []).map((r) => r.bucket),
  datasets: [{ data: (dataset.value?.durationBuckets || []).map((r) => r.count), backgroundColor: '#3B82F6' }],
}));

const serviceChart = computed(() => {
  const rows = dataset.value?.delayByService || [];
  return {
    labels: rows.map((r) => r.service_type),
    datasets: [
      { label: 'Records', data: rows.map((r) => r.count), backgroundColor: '#0EA5A4' },
      { label: 'Delayed', data: rows.map((r) => r.delayed), backgroundColor: '#EF4444' },
    ],
  };
});

const routeAgg = computed(() => overview.value?.routes?.aggregate || null);

onMounted(load);
</script>

<template>
  <div>
    <div class="page-head">
      <div>
        <div class="eyebrow">Module 9 · Performance analytics</div>
        <h1>Analytics</h1>
        <p class="lede">
          Interactive business visualisations over your orders, routes and historical dataset —
          with every derived figure labelled and every estimate disclaimed.
        </p>
      </div>
      <div class="row" style="gap: 10px">
        <select v-model="days" class="select" style="width: 160px" @change="load">
          <option :value="30">Last 30 days</option>
          <option :value="90">Last 90 days</option>
          <option :value="180">Last 180 days</option>
          <option :value="365">Last 365 days</option>
        </select>
        <button class="btn" @click="load"><AppIcon name="refresh" :size="14" /> Refresh</button>
      </div>
    </div>

    <div v-if="error" class="alert error mb-2">{{ error }}</div>
    <LoadingBlock v-if="loading" label="Crunching numbers…" />

    <template v-else-if="overview">
      <div class="grid kpi mb-3">
        <KpiCard v-for="k in kpiCards" :key="k.label" v-bind="k" />
      </div>

      <div class="card mb-3">
        <div class="card-head">
          <h3>Order volume over time</h3>
          <span class="tiny muted">daily aggregates · last {{ days }} days</span>
        </div>
        <div class="card-body">
          <BaseChart type="line" :labels="trendChart.labels" :datasets="trendChart.datasets" :height="290" />
        </div>
      </div>

      <div class="grid two mb-3">
        <div class="card">
          <div class="card-head"><h3>Lateness distribution</h3></div>
          <div class="card-body">
            <BaseChart type="doughnut" :labels="delayChart.labels" :datasets="delayChart.datasets" :height="270" />
          </div>
        </div>
        <div class="card">
          <div class="card-head"><h3>Deliveries by district</h3></div>
          <div class="card-body">
            <BaseChart type="bar" :labels="geoChart.labels" :datasets="geoChart.datasets" :height="270" />
          </div>
        </div>
      </div>

      <div class="grid two mb-3">
        <div class="card">
          <div class="card-head"><h3>Operator comparison</h3></div>
          <div class="card-body">
            <BaseChart type="bar" :labels="operatorChart.labels" :datasets="operatorChart.datasets" :height="270" />
          </div>
          <div class="table-wrap" style="border-top: 1px solid var(--border)">
            <table class="data">
              <thead>
                <tr><th>Operator</th><th class="right">Orders</th><th class="right">Delivered</th><th class="right">Delayed</th><th class="right">Avg lateness</th></tr>
              </thead>
              <tbody>
                <tr v-for="o in overview.operators" :key="o.name">
                  <td>
                    <div class="cell-title">{{ o.name }}</div>
                    <div class="cell-sub">{{ o.vehicle_type }}</div>
                  </td>
                  <td class="right mono">{{ o.total }}</td>
                  <td class="right mono" style="color: var(--green-600)">{{ o.delivered }}</td>
                  <td class="right mono" style="color: var(--red-600)">{{ o.delayed }}</td>
                  <td class="right mono">{{ o.avg_lateness_min != null ? fmt1(o.avg_lateness_min) + ' min' : '—' }}</td>
                </tr>
              </tbody>
            </table>
          </div>
        </div>

        <div class="card">
          <div class="card-head"><h3>Model risk vs actual outcome</h3></div>
          <div class="card-body">
            <BaseChart type="bar" :labels="riskChart.labels" :datasets="riskChart.datasets" :height="230" />
            <div class="alert info mt-2">
              <AppIcon name="info" :size="16" />
              <div class="tiny">
                Compares the latest stored prediction per order against whether the order actually ended
                up delayed. Sample sizes are shown by the bars — read with care.
              </div>
            </div>
          </div>
        </div>
      </div>

      <div class="grid two mb-3">
        <div class="card">
          <div class="card-head"><h3>Weekly performance</h3></div>
          <div class="card-body">
            <BaseChart type="line" :labels="weekChart.labels" :datasets="weekChart.datasets" :height="250" />
          </div>
        </div>
        <div class="card">
          <div class="card-head"><h3>Historical duration buckets</h3></div>
          <div class="card-body">
            <BaseChart type="bar" :labels="durationChart.labels" :datasets="durationChart.datasets" :height="250" :legend="false" />
          </div>
        </div>
      </div>

      <!-- route savings -->
      <div class="card mb-3">
        <div class="card-head">
          <h3>Route optimisation savings</h3>
          <span class="badge plain" style="background: var(--amber-100); color: var(--amber-600)">estimate</span>
        </div>
        <div class="card-body">
          <div class="row wrap" style="gap: 34px">
            <div class="s">
              <div class="tiny muted" style="text-transform: uppercase; font-weight: 700; letter-spacing: 0.07em">Routes optimised</div>
              <div class="mono" style="font-size: 25px; font-weight: 800; margin-top: 4px">{{ routeAgg?.routes ?? 0 }}</div>
            </div>
            <div class="s">
              <div class="tiny muted" style="text-transform: uppercase; font-weight: 700; letter-spacing: 0.07em">Original distance</div>
              <div class="mono" style="font-size: 25px; font-weight: 800; margin-top: 4px">{{ fmt1(routeAgg?.original_km) }} km</div>
            </div>
            <div class="s">
              <div class="tiny muted" style="text-transform: uppercase; font-weight: 700; letter-spacing: 0.07em">Optimised distance</div>
              <div class="mono" style="font-size: 25px; font-weight: 800; margin-top: 4px">{{ fmt1(routeAgg?.optimized_km) }} km</div>
            </div>
            <div class="s">
              <div class="tiny muted" style="text-transform: uppercase; font-weight: 700; letter-spacing: 0.07em">Distance saved</div>
              <div class="mono" style="font-size: 25px; font-weight: 800; margin-top: 4px; color: var(--green-600)">
                {{ fmt1(routeAgg?.saved_km) }} km ({{ routeAgg?.distance_reduction_pct }}%)
              </div>
            </div>
            <div class="s">
              <div class="tiny muted" style="text-transform: uppercase; font-weight: 700; letter-spacing: 0.07em">Est. savings</div>
              <div class="mono" style="font-size: 25px; font-weight: 800; margin-top: 4px; color: var(--amber-600)">
                {{ fmtMoney(overview.routes.estimated_savings_tnd) }}
              </div>
              <div class="tiny muted" style="margin-top: 4px">
                fuel {{ fmtMoney(overview.routes.breakdown.fuel_tnd) }} + labour {{ fmtMoney(overview.routes.breakdown.labour_tnd) }}
              </div>
            </div>
          </div>
          <div class="alert warn mt-3">
            <AppIcon name="alert" :size="16" />
            <div>{{ overview.routes.disclaimer }}</div>
          </div>
        </div>
      </div>

      <div class="grid two">
        <div class="card">
          <div class="card-head"><h3>Delay rate by service type (dataset)</h3></div>
          <div class="card-body">
            <BaseChart type="bar" :labels="serviceChart.labels" :datasets="serviceChart.datasets" :height="250" />
          </div>
        </div>
        <div class="card pad">
          <div class="eyebrow">How these numbers are produced</div>
          <ul class="tiny subtle" style="margin: 12px 0 0; padding-left: 18px; line-height: 1.95">
            <li>Success rate = delivered ÷ (delivered + delayed) — settled orders only.</li>
            <li>Lateness compares delivered_at against promised_at per order.</li>
            <li>Operator figures include only orders assigned to that operator in the window.</li>
            <li>Savings multiply measured km/minutes saved by the unit costs in Settings.</li>
            <li>Dataset charts read the historical table that trains the model; businesses can replace it via CSV import.</li>
          </ul>
        </div>
      </div>
    </template>
  </div>
</template>
