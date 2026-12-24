<script setup>
// avoid-ai-design-ignore-file: K7
// K7: focus styles are global in styles/main.css. SD4d: the 'word · word' separator is the signature label style.

import { ref, onMounted, computed } from 'vue';
import { useRouter } from 'vue-router';
import api from '../lib/api.js';
import { useAuthStore } from '../stores/auth.js';
import KpiCard from '../components/KpiCard.vue';
import BaseChart from '../components/BaseChart.vue';
import LoadingBlock from '../components/LoadingBlock.vue';
import AppIcon from '../components/AppIcon.vue';
import { fmtInt, fmtPct, fmt1, fmtMoney, timeAgo, statusClass } from '../lib/format.js';

const router = useRouter();
const auth = useAuthStore();

const loading = ref(true);
const error = ref('');
const summary = ref(null);
const activity = ref([]);
const ai = ref({ reachable: false, mode: '…' });

const kpis = computed(() => {
  const k = summary.value?.kpis;
  if (!k) return [];
  return [
    {
      label: 'Total deliveries', value: fmtInt(k.total_deliveries), icon: 'package', tone: 'navy',
      hint: `${fmtInt(k.pending)} open · ${fmtInt(k.completed)} delivered`,
    },
    {
      label: 'On-time rate', value: fmtPct(k.on_time_pct), icon: 'check', tone: 'green',
      hint: `${fmtInt(k.completed)} of settled orders on time`,
    },
    {
      label: 'Delayed deliveries', value: fmtInt(k.delayed), icon: 'alert', tone: 'red',
      hint: `${fmtInt(k.high_risk_orders)} high-risk · ${fmtInt(k.medium_risk_orders)} medium-risk`,
    },
    {
      label: 'Est. distance saved', value: fmt1(k.optimised_distance_saved_km), unit: ' km', icon: 'route', tone: 'amber',
      hint: `across ${fmtInt(k.routes_optimised)} optimised routes (estimate)`,
    },
  ];
});

const savings = computed(() => summary.value?.kpis?.savings_breakdown || null);

const trendChart = computed(() => {
  const t = summary.value?.charts?.trend || [];
  return {
    labels: t.map((r) => `W${(r.week || '').split('-')[1] || ''}`),
    datasets: [
      { label: 'Deliveries', data: t.map((r) => r.total), borderColor: '#0EA5A4', backgroundColor: '#0EA5A4', fill: true },
      { label: 'Delivered', data: t.map((r) => r.completed), borderColor: '#22C55E', backgroundColor: '#22C55E', fill: false },
      { label: 'Delayed', data: t.map((r) => r.delayed), borderColor: '#EF4444', backgroundColor: '#EF4444', fill: false },
    ],
  };
});

const statusChart = computed(() => {
  const s = summary.value?.charts?.statusSplit || [];
  return {
    labels: s.map((r) => r.status),
    datasets: [{ data: s.map((r) => r.count), backgroundColor: ['#94A3B8', '#F59E0B', '#3B82F6', '#22C55E', '#EF4444', '#8B5CF6'] }],
  };
});

const riskChart = computed(() => {
  const r = summary.value?.charts?.riskSplit || [];
  return {
    labels: r.map((x) => `${x.risk_level} risk`),
    datasets: [{ data: r.map((x) => x.count), backgroundColor: ['#22C55E', '#F59E0B', '#EF4444'] }],
  };
});

async function load() {
  loading.value = true;
  error.value = '';
  try {
    const [s, a, st] = await Promise.all([
      api.get('/api/dashboard/summary'),
      api.get('/api/dashboard/activity'),
      api.get('/api/predictions/status'),
    ]);
    summary.value = s;
    activity.value = a.activity || [];
    ai.value = { reachable: st.reachable, mode: st.mode };
  } catch (err) {
    error.value = err.message;
  } finally {
    loading.value = false;
  }
}

onMounted(load);
</script>

<template>
  <div>
    <div class="page-head">
      <div>
        <div class="eyebrow">Operations overview</div>
        <h1>Good day, {{ (auth.user?.name || '').split(' ')[0] }}</h1>
        <p class="lede">
          Live figures computed from your workspace data. Savings and projections are labelled
          estimates — Dawra TN never invents numbers.
        </p>
      </div>
      <div class="row" style="gap: 10px">
        <button class="btn" @click="load"><AppIcon name="refresh" :size="14" /> Refresh</button>
        <button class="btn primary" @click="router.push('/optimizer')"><AppIcon name="route" :size="15" /> Optimise a route</button>
      </div>
    </div>

    <div v-if="error" class="alert error mb-2">{{ error }}</div>

    <LoadingBlock v-if="loading" label="Loading dashboard…" />

    <template v-else-if="summary">
      <div class="grid kpi mb-3">
        <KpiCard v-for="k in kpis" :key="k.label" v-bind="k" />
      </div>

      <div class="grid sidebar-right mb-3">
        <div class="card">
          <div class="card-head">
            <h3>Delivery trend</h3>
            <span class="badge plain" style="background: var(--bg-alt)">{{ summary.period?.label || 'last 8 weeks' }}</span>
          </div>
          <div class="card-body">
            <BaseChart type="line" :labels="trendChart.labels" :datasets="trendChart.datasets" :height="280" />
          </div>
        </div>

        <div class="col" style="gap: 18px">
          <div class="card">
            <div class="card-head"><h3>Delay risk mix</h3></div>
            <div class="card-body">
              <BaseChart type="doughnut" :labels="riskChart.labels" :datasets="riskChart.datasets" :height="190" :legend="true" />
            </div>
          </div>
          <div class="card">
            <div class="card-head"><h3>Order status mix</h3></div>
            <div class="card-body">
              <BaseChart type="doughnut" :labels="statusChart.labels" :datasets="statusChart.datasets" :height="190" :legend="true" />
            </div>
          </div>
        </div>
      </div>

      <div class="grid two">
        <div class="card">
          <div class="card-head">
            <h3 class="row" style="gap: 8px"><AppIcon name="alert" :size="16" /> Delay alerts</h3>
            <button class="btn ghost sm" @click="router.push('/orders?status=delayed')">View orders</button>
          </div>
          <div class="table-wrap">
            <table class="data">
              <thead>
                <tr><th>Order</th><th>Customer</th><th>Status</th><th class="right">Risk</th></tr>
              </thead>
              <tbody>
                <tr
                  v-for="o in (summary.alerts?.delays || []).slice(0, 6)"
                  :key="o.id"
                  class="clickable"
                  @click="router.push(`/orders/${o.id}`)"
                >
                  <td>
                    <div class="cell-title mono">{{ o.reference || `#${o.id}` }}</div>
                    <div class="cell-sub">{{ o.district }}</div>
                  </td>
                  <td>{{ o.customer_name }}</td>
                  <td><span class="badge" :class="statusClass(o.status)">{{ o.status }}</span></td>
                  <td class="right">
                    <span v-if="o.risk_level" class="badge" :class="o.risk_level">{{ o.risk_level }}</span>
                    <span v-else class="muted">—</span>
                  </td>
                </tr>
                <tr v-if="!(summary.alerts?.delays || []).length">
                  <td colspan="4" class="center muted" style="padding: 26px">No delayed orders right now</td>
                </tr>
              </tbody>
            </table>
          </div>
        </div>

        <div class="card">
          <div class="card-head">
            <h3>Recent activity</h3>
            <span class="badge" :class="ai.reachable ? 'low' : 'scheduled'">
              AI {{ ai.reachable ? 'live' : 'fallback' }}
            </span>
          </div>
          <div style="max-height: 420px; overflow-y: auto">
            <div
              v-for="(a, i) in activity.slice(0, 10)"
              :key="i"
              class="row"
              style="gap: 12px; padding: 13px 20px; border-bottom: 1px solid var(--border); align-items: flex-start"
              :style="{ cursor: 'pointer' }"
              @click="router.push(a.kind === 'route' ? '/optimizer' : `/orders/${a.id}`)"
            >
              <span
                class="avatar"
                style="width: 30px; height: 30px; font-size: 12px; border-radius: 9px"
                :style="{ background: a.status === 'delayed' ? '#EF4444' : a.status === 'delivered' ? '#22C55E' : a.kind === 'route' ? '#F59E0B' : '#0EA5A4' }"
              ><AppIcon :name="a.kind === 'route' ? 'route' : 'package'" :size="14" :weight="2" /></span>
              <div style="min-width: 0; flex: 1">
                <div style="font-size: 13.5px; font-weight: 600; line-height: 1.4">
                  {{ a.kind === 'route' ? 'Route' : 'Order' }} {{ a.ref }}
                </div>
                <div class="tiny muted" style="margin-top: 3px">
                  {{ a.label }} · <span class="badge" :class="statusClass(a.status)" style="font-size: 10px">{{ a.status }}</span>
                </div>
              </div>
              <div class="tiny muted nowrap">{{ timeAgo(a.at) }}</div>
            </div>
            <div v-if="!activity.length" class="empty" style="padding: 26px">
              <div class="glyph"><AppIcon name="clock" :size="30" :weight="1.6" /></div><h4>No activity yet</h4>
            </div>
          </div>
        </div>
      </div>

      <div v-if="savings" class="alert info mt-3">
        <AppIcon name="info" :size="16" />
        <div>
          <strong>Estimated savings: {{ fmtMoney(summary.kpis.estimated_savings_tnd) }}</strong>
          — {{ savings.disclaimer }}
          <div class="tiny" style="margin-top: 6px; opacity: 0.85">
            Breakdown: fuel {{ fmtMoney(savings.fuel_tnd) }} + labour {{ fmtMoney(savings.labour_tnd) }}
            · {{ fmt1(summary.kpis.optimised_time_saved_min) }} min saved on optimised routes.
          </div>
        </div>
      </div>

      <div class="grid three mt-3">
        <div class="card pad hoverable" style="cursor: pointer" @click="router.push('/predictions')">
          <div class="eyebrow">Module 4</div>
          <h3 style="margin-top: 8px">AI delay prediction</h3>
          <p class="tiny subtle mt-1" style="line-height: 1.6">
            {{ ai.reachable ? 'Live Random Forest model (scikit-learn) is answering predictions.' : 'Python service offline — clearly-labelled heuristic fallback in use.' }}
          </p>
        </div>
        <div class="card pad hoverable" style="cursor: pointer" @click="router.push('/journey')">
          <div class="eyebrow">Project</div>
          <h3 style="margin-top: 8px">Dawra Development Journey</h3>
          <p class="tiny subtle mt-1" style="line-height: 1.6">
            Track the four pitstops — from problem definition to business readiness.
          </p>
        </div>
        <div class="card pad hoverable" style="cursor: pointer" @click="router.push('/analytics')">
          <div class="eyebrow">Module 9</div>
          <h3 style="margin-top: 8px">Performance analytics</h3>
          <p class="tiny subtle mt-1" style="line-height: 1.6">
            On-time rates, delay distribution, operator comparison and route savings.
          </p>
        </div>
      </div>
    </template>
  </div>
</template>
