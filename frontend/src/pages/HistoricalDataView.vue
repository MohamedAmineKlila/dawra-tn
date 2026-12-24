<script setup>
// avoid-ai-design-ignore-file: K7
// K7: focus styles are global in styles/main.css. SD4d: the 'word · word' separator is the signature label style.

import { ref, computed, onMounted } from 'vue';
import api from '../lib/api.js';
import { useToastStore } from '../stores/toast.js';
import { useAuthStore } from '../stores/auth.js';
import LoadingBlock from '../components/LoadingBlock.vue';
import EmptyState from '../components/EmptyState.vue';
import ModalDialog from '../components/ModalDialog.vue';
import BaseChart from '../components/BaseChart.vue';
import AppIcon from '../components/AppIcon.vue';
import { fmtInt, fmt1, fmtDate, fmtPct } from '../lib/format.js';

const toasts = useToastStore();
const auth = useAuthStore();

const loading = ref(true);
const error = ref('');
const stats = ref(null);
const records = ref([]);
const total = ref(0);
const page = ref(1);
const limit = ref(25);
const tab = ref('overview');

const showImport = ref(false);
const importStep = ref('upload'); // upload | validate | done
const importFile = ref(null);
const csvText = ref('');
const report = ref(null);
const anonymize = ref(true);
const busy = ref(false);

const canManage = computed(() => auth.canManage);

async function load() {
  loading.value = true;
  error.value = '';
  try {
    const [s, r] = await Promise.all([
      api.get('/api/history/stats'),
      api.get('/api/history', { page: page.value, limit: limit.value }),
    ]);
    stats.value = s;
    records.value = r.records || [];
    total.value = r.total || 0;
  } catch (err) {
    error.value = err.message;
  } finally {
    loading.value = false;
  }
}

const pages = computed(() => Math.max(1, Math.ceil(total.value / limit.value)));

const districtChart = computed(() => {
  const rows = stats.value?.distributions?.byDistrict || [];
  return {
    labels: rows.map((r) => r.district),
    datasets: [
      { label: 'Records', data: rows.map((r) => r.count), backgroundColor: '#0EA5A4' },
      { label: 'Delayed', data: rows.map((r) => r.delayed), backgroundColor: '#EF4444' },
    ],
  };
});

const dayChart = computed(() => {
  const order = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];
  const rows = [...(stats.value?.distributions?.byDay || [])].sort(
    (a, b) => order.indexOf(a.day_of_week) - order.indexOf(b.day_of_week)
  );
  return {
    labels: rows.map((r) => r.day_of_week.slice(0, 3)),
    datasets: [{ label: 'Delay rate %', data: rows.map((r) => (r.count ? Math.round((r.delayed / r.count) * 1000) / 10 : 0)), backgroundColor: '#F59E0B' }],
  };
});

const hourChart = computed(() => {
  const rows = stats.value?.distributions?.byHour || [];
  return {
    labels: rows.map((r) => `${r.hour}h`),
    datasets: [
      { label: 'Records', data: rows.map((r) => r.count), borderColor: '#0B2545', backgroundColor: '#0B2545', fill: true },
    ],
  };
});

const qualityChart = computed(() => {
  const q = stats.value?.quality;
  if (!q) return { labels: [], datasets: [] };
  return {
    labels: ['clean', 'missing values', 'invalid'],
    datasets: [{ data: [q.clean, q.missing, q.invalid], backgroundColor: ['#22C55E', '#F59E0B', '#EF4444'] }],
  };
});

async function pickFile(e) {
  const file = e.target.files?.[0];
  if (!file) return;
  importFile.value = file;
  csvText.value = await file.text();
  importStep.value = 'validate';
  await validateCsv();
}

async function validateCsv() {
  busy.value = true;
  try {
    const res = await api.post('/api/history/validate', { csv: csvText.value });
    report.value = res.report;
  } catch (err) {
    toasts.error(err.message);
  } finally {
    busy.value = false;
  }
}

async function doImport() {
  busy.value = true;
  try {
    const res = await api.post('/api/history/import', {
      csv: csvText.value,
      filename: importFile.value?.name || 'upload.csv',
      anonymize: anonymize.value,
    });
    report.value = res.report;
    importStep.value = 'done';
    toasts.success(`Imported ${res.imported} records (${res.report?.rejected_rows || 0} rejected)`);
    await load();
  } catch (err) {
    toasts.error(err.message);
  } finally {
    busy.value = false;
  }
}

async function cleanData() {
  busy.value = true;
  try {
    const res = await api.post('/api/history/clean');
    toasts.success(res.message || 'Cleaning applied');
    await load();
  } catch (err) {
    toasts.error(err.message);
  } finally {
    busy.value = false;
  }
}

async function exportCsv() {
  try {
    const res = await api.raw('/api/history/export', { anonymize: 'true', limit: 5000 });
    const blob = await res.blob();
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `dawra-history-${new Date().toISOString().slice(0, 10)}.csv`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1500);
    toasts.success('CSV exported (anonymised)');
  } catch (err) {
    toasts.error(err.message);
  }
}

function resetImport() {
  showImport.value = false;
  importStep.value = 'upload';
  importFile.value = null;
  csvText.value = '';
  report.value = null;
}

onMounted(load);
</script>

<template>
  <div>
    <div class="page-head">
      <div>
        <div class="eyebrow">Module 8 · Historical data management</div>
        <h1>Historical Data</h1>
        <p class="lede">
          The dataset that trains and validates the delay model. Upload, validate, clean and export
          records — every row carries a data-quality flag and every source is disclosed.
        </p>
      </div>
      <div class="row" style="gap: 10px">
        <button class="btn" :disabled="busy" @click="cleanData">
          <span v-if="busy" class="spinner sm"></span>
          <AppIcon name="check" :size="15" /> Apply cleaning
        </button>
        <button class="btn" @click="exportCsv"><AppIcon name="download" :size="15" /> Export CSV</button>
        <button v-if="canManage" class="btn primary" @click="showImport = true"><AppIcon name="upload" :size="15" /> Import CSV</button>
      </div>
    </div>

    <div v-if="error" class="alert error mb-2">{{ error }}</div>
    <LoadingBlock v-if="loading" label="Loading dataset…" />

    <template v-else-if="stats">
      <div class="grid kpi mb-3">
        <div class="card kpi is-navy">
          <div class="label">Total records</div>
          <div class="value mono">{{ fmtInt(stats.overview.total) }}</div>
          <div class="delta muted">
            {{ fmtDate(stats.overview.first_record) }} → {{ fmtDate(stats.overview.last_record) }}
          </div>
        </div>
        <div class="card kpi is-amber">
          <div class="label">Delay rate</div>
          <div class="value mono">{{ fmtPct(stats.overview.delay_rate_pct) }}</div>
          <div class="delta muted">of all historical records</div>
        </div>
        <div class="card kpi is-green">
          <div class="label">Data completeness</div>
          <div class="value mono">{{ fmtPct(stats.quality.completeness_pct) }}</div>
          <div class="delta muted">{{ stats.quality.duplicate_record_ids }} duplicate ids</div>
        </div>
        <div class="card kpi is-navy">
          <div class="label">Avg duration / distance</div>
          <div class="value mono" style="font-size: 22px">
            {{ fmt1(stats.overview.avg_duration) }} min · {{ fmt1(stats.overview.avg_distance) }} km
          </div>
          <div class="delta muted">dataset averages</div>
        </div>
      </div>

      <div class="alert info mb-3">
        <AppIcon name="info" :size="16" />
        <div>
          <strong>Data provenance:</strong> {{ stats.provenance.note }}
          <span v-for="s in stats.provenance.sources" :key="s.source" class="badge plain ml-1" style="margin-left: 8px; background: #fff">
            {{ s.source }} · {{ s.count }}
          </span>
        </div>
      </div>

      <div class="tabs mb-3">
        <button class="tab" :class="{ active: tab === 'overview' }" @click="tab = 'overview'">Quality &amp; distributions</button>
        <button class="tab" :class="{ active: tab === 'records' }" @click="tab = 'records'">Browse records</button>
        <button class="tab" :class="{ active: tab === 'imports' }" @click="tab = 'imports'">Import history ({{ stats.imports.length }})</button>
      </div>

      <!-- OVERVIEW -->
      <template v-if="tab === 'overview'">
        <div class="grid two mb-3">
          <div class="card">
            <div class="card-head"><h3>Records by district</h3></div>
            <div class="card-body">
              <BaseChart type="bar" :labels="districtChart.labels" :datasets="districtChart.datasets" :height="280" />
            </div>
          </div>
          <div class="card">
            <div class="card-head"><h3>Data quality breakdown</h3></div>
            <div class="card-body">
              <BaseChart type="doughnut" :labels="qualityChart.labels" :datasets="qualityChart.datasets" :height="280" />
            </div>
          </div>
        </div>

        <div class="grid two">
          <div class="card">
            <div class="card-head"><h3>Delay rate by day of week</h3></div>
            <div class="card-body">
              <BaseChart type="bar" :labels="dayChart.labels" :datasets="dayChart.datasets" :height="240" :legend="false" />
            </div>
          </div>
          <div class="card">
            <div class="card-head"><h3>Volume by hour of day</h3></div>
            <div class="card-body">
              <BaseChart type="line" :labels="hourChart.labels" :datasets="hourChart.datasets" :height="240" :legend="false" />
            </div>
          </div>
        </div>

        <div class="card mt-3">
          <div class="card-head"><h3>Missing values by column</h3></div>
          <div class="card-body row wrap" style="gap: 26px">
            <div v-for="(v, k) in stats.quality.missing_by_column" :key="k" class="s">
              <div class="tiny muted" style="text-transform: uppercase; letter-spacing: 0.07em; font-weight: 700">{{ k.replace('_', ' ') }}</div>
              <div class="mono" style="font-size: 21px; font-weight: 800; margin-top: 4px" :style="{ color: v ? 'var(--amber-600)' : 'var(--green-600)' }">
                {{ v ?? 0 }}
              </div>
            </div>
          </div>
        </div>
      </template>

      <!-- RECORDS -->
      <template v-else-if="tab === 'records'">
        <div class="card">
          <div class="table-wrap">
            <table class="data">
              <thead>
                <tr>
                  <th>Record</th><th>Date</th><th>District</th><th class="right">Distance</th>
                  <th class="right">Duration</th><th class="right">Delay</th><th>Weather / traffic</th><th>Quality</th>
                </tr>
              </thead>
              <tbody>
                <tr v-for="r in records" :key="r.id">
                  <td class="cell-title mono tiny">{{ r.record_id }}</td>
                  <td class="tiny nowrap">{{ r.order_created_at }}</td>
                  <td>{{ r.district }}</td>
                  <td class="right mono">{{ r.distance_km != null ? fmt1(r.distance_km) : '—' }}</td>
                  <td class="right mono">{{ r.duration_min != null ? fmt1(r.duration_min) : '—' }}</td>
                  <td class="right mono" :style="{ color: r.is_delayed ? 'var(--red-600)' : 'var(--green-600)' }">
                    {{ r.delay_min != null ? (r.delay_min > 0 ? '+' : '') + r.delay_min : '—' }}
                  </td>
                  <td class="tiny">{{ r.weather || '—' }} / {{ r.traffic_level || '—' }}</td>
                  <td><span class="badge" :class="r.data_quality">{{ r.data_quality }}</span></td>
                </tr>
              </tbody>
            </table>
          </div>
          <div class="row between" style="padding: 14px 18px; border-top: 1px solid var(--border)">
            <span class="tiny muted">Page {{ page }} of {{ pages }} · {{ fmtInt(total) }} records</span>
            <div class="row" style="gap: 8px">
              <button class="btn sm" :disabled="page <= 1" @click="page--; load()"><AppIcon name="chevron-left" :size="14" /> Prev</button>
              <button class="btn sm" :disabled="page >= pages" @click="page++; load()">Next <AppIcon name="chevron-right" :size="14" /></button>
            </div>
          </div>
        </div>
      </template>

      <!-- IMPORTS -->
      <template v-else>
        <div class="card">
          <div class="table-wrap">
            <table class="data">
              <thead>
                <tr><th>File</th><th>Status</th><th class="right">Rows</th><th class="right">Imported</th><th class="right">Rejected</th><th>When</th></tr>
              </thead>
              <tbody>
                <tr v-for="i in stats.imports" :key="i.id">
                  <td class="cell-title">{{ i.filename }}</td>
                  <td><span class="badge" :class="i.status === 'completed' ? 'low' : 'medium'">{{ i.status }}</span></td>
                  <td class="right mono">{{ i.total_rows ?? '—' }}</td>
                  <td class="right mono" style="color: var(--green-600)">{{ i.imported_rows ?? '—' }}</td>
                  <td class="right mono" style="color: var(--red-600)">{{ i.rejected_rows ?? '—' }}</td>
                  <td class="tiny muted nowrap">{{ i.created_at }}</td>
                </tr>
              </tbody>
            </table>
          </div>
          <div v-if="!stats.imports.length" class="card-body">
            <EmptyState glyph="upload" title="No imports yet" message="The current dataset is the project's authorised historical file." />
          </div>
        </div>
      </template>
    </template>

    <!-- import modal -->
    <ModalDialog v-if="showImport" title="Import historical records (CSV)" :busy="busy" wide @close="resetImport">
      <template v-if="importStep === 'upload'">
        <div class="alert info mb-2">
          <AppIcon name="info" :size="16" />
          <div>
            Expected columns include
            <span class="mono tiny">record_id, order_created_at, promised_at, delivered_at, district,
            latitude, longitude, distance_km, day_of_week, hour_of_day, items_count, …</span>
            — the validator will tell you what is missing before anything is written.
          </div>
        </div>
        <div class="field">
          <label>CSV file</label>
          <input type="file" accept=".csv,text/csv" class="input" style="padding: 9px" @change="pickFile" />
          <span class="hint">Nothing is stored until you confirm the validation report.</span>
        </div>
      </template>

      <template v-else-if="importStep === 'validate' && report">
        <div class="row wrap mb-2" style="gap: 26px">
          <div><div class="tiny muted">Rows</div><div class="mono" style="font-size: 22px; font-weight: 800">{{ report.total_rows }}</div></div>
          <div><div class="tiny muted">Accepted</div><div class="mono" style="font-size: 22px; font-weight: 800; color: var(--green-600)">{{ report.accepted_rows }}</div></div>
          <div><div class="tiny muted">Rejected</div><div class="mono" style="font-size: 22px; font-weight: 800; color: var(--red-600)">{{ report.rejected_rows }}</div></div>
          <div><div class="tiny muted">Duplicates</div><div class="mono" style="font-size: 22px; font-weight: 800; color: var(--amber-600)">{{ report.duplicates }}</div></div>
          <div><div class="tiny muted">Columns</div><div class="mono" style="font-size: 22px; font-weight: 800">{{ report.columns_present }}/{{ report.columns_expected }}</div></div>
        </div>

        <div v-if="report.missing_columns?.length" class="alert warn mb-2">
          <AppIcon name="alert" :size="16" />
          <div><strong>Missing columns:</strong> {{ report.missing_columns.join(', ') }}</div>
        </div>

        <div v-if="report.issues?.length" class="card mb-2">
          <div class="card-head"><h3>Issues found</h3></div>
          <div class="table-wrap">
            <table class="data">
              <thead><tr><th>Type</th><th>Field</th><th class="right">Count</th></tr></thead>
              <tbody>
                <tr v-for="i in report.issues" :key="i.type + i.field">
                  <td><span class="badge" :class="i.type === 'duplicate' ? 'medium' : i.type === 'invalid' ? 'high' : 'missing'">{{ i.type }}</span></td>
                  <td class="mono tiny">{{ i.field }}</td>
                  <td class="right mono">{{ i.count }}</td>
                </tr>
              </tbody>
            </table>
          </div>
        </div>

        <label class="row" style="gap: 10px; font-size: 13.5px; color: var(--text-2)">
          <input v-model="anonymize" type="checkbox" style="width: 16px; height: 16px; accent-color: var(--teal-600)" />
          Anonymise operator identifiers on import (recommended)
        </label>
        <div class="tiny muted mt-1">Validation was a dry run — nothing has been written yet.</div>
      </template>

      <template v-else>
        <div class="alert success mb-2"><AppIcon name="check" :size="16" /><div>Import finished. {{ report?.accepted_rows }} rows processed.</div></div>
        <div class="tiny subtle">Review the dataset in the Quality tab — new rows appear with their quality flags.</div>
      </template>

      <template #footer>
        <button class="btn" :disabled="busy" @click="resetImport">Close</button>
        <button v-if="importStep === 'validate'" class="btn" :disabled="busy" @click="importStep = 'upload'">Choose another file</button>
        <button v-if="importStep === 'validate'" class="btn primary" :disabled="busy || !report?.accepted_rows" @click="doImport">
          <span v-if="busy" class="spinner sm" style="border-top-color: #fff"></span>
          Import {{ report?.accepted_rows }} rows
        </button>
        <button v-if="importStep === 'done'" class="btn primary" @click="resetImport">Done</button>
      </template>
    </ModalDialog>
  </div>
</template>
