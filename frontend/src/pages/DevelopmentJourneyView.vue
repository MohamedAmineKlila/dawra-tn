<script setup>
// avoid-ai-design-ignore-file: K7, SD4d
// K7: focus styles are global in styles/main.css. SD4d: the 'word · word' separator is the signature label style.

import { ref, computed, onMounted } from 'vue';
import api from '../lib/api.js';
import { useToastStore } from '../stores/toast.js';
import { useAuthStore } from '../stores/auth.js';
import LoadingBlock from '../components/LoadingBlock.vue';
import AppIcon from '../components/AppIcon.vue';

const toasts = useToastStore();
const auth = useAuthStore();

const loading = ref(true);
const error = ref('');
const data = ref(null);
const expanded = ref(null);
const busy = ref(false);

const CATEGORY_META = {
  objective: { label: 'Objective', icon: 'flag' },
  activity: { label: 'Activities', icon: 'sliders' },
  deliverable: { label: 'Deliverables', icon: 'package' },
  validation: { label: 'Validation', icon: 'check' },
  evidence: { label: 'Evidence', icon: 'external' },
};

const isAdmin = computed(() => auth.isAdmin);

const overall = computed(() => {
  const ps = data.value?.pitstops || [];
  if (!ps.length) return 0;
  return Math.round(ps.reduce((s, p) => s + (p.progress || 0), 0) / ps.length);
});

async function load() {
  loading.value = true;
  error.value = '';
  try {
    data.value = await api.get('/api/pitstops');
    const firstIncomplete = data.value.pitstops.find((p) => p.status !== 'completed');
    expanded.value = (firstIncomplete || data.value.pitstops[0])?.id;
  } catch (err) {
    error.value = err.message;
  } finally {
    loading.value = false;
  }
}

async function toggleItem(pit, item) {
  if (!isAdmin.value) return;
  busy.value = true;
  const next = item.status === 'done' ? 'pending' : 'done';
  try {
    const res = await api.patch(`/api/pitstops/${pit.id}/items/${item.id}`, { status: next });
    item.status = res.item.status;
    const idx = data.value.pitstops.findIndex((p) => p.id === pit.id);
    data.value.pitstops[idx].progress = res.pitstop.progress;
    data.value.pitstops[idx].status = res.pitstop.status;
    toasts.success(`Item → ${next}`);
  } catch (err) {
    toasts.error(err.message);
  } finally {
    busy.value = false;
  }
}

function itemsByCategory(pit) {
  const groups = {};
  for (const c of Object.keys(CATEGORY_META)) groups[c] = [];
  for (const i of pit.items) (groups[i.category] ||= []).push(i);
  return groups;
}

onMounted(load);
</script>

<template>
  <div>
    <div class="page-head">
      <div>
        <div class="eyebrow">Project · Methodology</div>
        <h1>Dawra Development Journey</h1>
        <p class="lede">
          The four pitstops that took DAWRA TN from a problem statement to a business-ready product —
          objectives, activities, deliverables, validation and evidence, tracked live from the
          project database.
        </p>
      </div>
      <button class="btn" @click="load"><AppIcon name="refresh" :size="14" /> Refresh</button>
    </div>

    <div v-if="error" class="alert error mb-2">{{ error }}</div>
    <LoadingBlock v-if="loading" label="Loading the journey…" />

    <template v-else-if="data">
      <!-- overall progress -->
      <div class="card mb-3" style="padding: 20px 22px">
        <div class="row between wrap" style="gap: 18px">
          <div>
            <div class="eyebrow">Overall progress</div>
            <div class="mono" style="font-size: 34px; font-weight: 800; letter-spacing: -0.03em; margin-top: 6px">
              {{ overall }}%
            </div>
            <div class="tiny muted mt-1">{{ data.methodology }}</div>
          </div>
          <div style="flex: 1; min-width: 260px">
            <div class="progress" style="height: 12px"><span :style="{ width: `${overall}%` }"></span></div>
            <div class="row between mt-1 tiny muted">
              <span>Pitstop 1 · Problem Definition</span>
              <span>Pitstop 4 · Business Readiness</span>
            </div>
          </div>
          <div class="row" style="gap: 10px">
            <span v-for="p in data.pitstops" :key="p.id" class="badge" :class="p.status === 'completed' ? 'done' : p.status === 'in_progress' ? 'medium' : 'not_started'">
              P{{ p.pitstop_number }} · {{ p.progress }}%
            </span>
          </div>
        </div>
        <div v-if="!isAdmin" class="tiny muted mt-2">
          Sign in as an administrator to update pitstop progress.
        </div>
      </div>

      <!-- timeline -->
      <div class="journey">
        <div
          v-for="p in data.pitstops"
          :key="p.id"
          class="journey-item"
          :class="{ completed: p.status === 'completed', in_progress: p.status === 'in_progress' }"
        >
          <div class="journey-node">
            <AppIcon v-if="p.status === 'completed'" name="check" :size="14" :weight="2.6" />
            <template v-else>{{ p.pitstop_number }}</template>
          </div>

          <div class="card mb-2">
            <div
              class="card-head"
              style="cursor: pointer; user-select: none"
              @click="expanded = expanded === p.id ? null : p.id"
            >
              <div>
                <div class="row" style="gap: 10px">
                  <h3>Pitstop {{ p.pitstop_number }} · {{ p.title }}</h3>
                  <span class="badge" :class="p.status === 'completed' ? 'done' : p.status === 'in_progress' ? 'medium' : 'not_started'">
                    {{ p.status.replace('_', ' ') }}
                  </span>
                </div>
                <div class="tiny muted" style="margin-top: 5px; max-width: 84ch; line-height: 1.55">
                  {{ p.description }}
                </div>
              </div>
              <div class="row" style="gap: 14px">
                <div class="right">
                  <div class="tiny muted">{{ p.counts.done }}/{{ p.counts.total }} items</div>
                  <div class="mono" style="font-weight: 800; font-size: 17px">{{ p.progress }}%</div>
                </div>
                <span class="icon-btn">{{ expanded === p.id ? '▾' : '▸' }}</span>
              </div>
            </div>

            <div v-if="expanded === p.id" class="card-body">
              <div class="progress mb-3" :class="{ amber: p.progress < 100 }">
                <span :style="{ width: `${p.progress}%` }"></span>
              </div>

              <div class="grid three" style="gap: 16px">
                <div v-for="(items, cat) in itemsByCategory(p)" :key="cat">
                  <div class="eyebrow row" style="margin-bottom: 9px; gap: 7px">
                    <AppIcon :name="CATEGORY_META[cat]?.icon || 'info'" :size="13" :weight="2" />
                    {{ CATEGORY_META[cat]?.label || cat }}
                  </div>
                  <div class="col" style="gap: 8px">
                    <label
                      v-for="item in items"
                      :key="item.id"
                      class="card pad row"
                      style="gap: 10px; align-items: flex-start; padding: 11px 13px; cursor: pointer"
                      :style="{ background: item.status === 'done' ? 'var(--green-100)' : 'var(--surface)', borderColor: item.status === 'done' ? '#bbf7d0' : 'var(--border)' }"
                    >
                      <input
                        type="checkbox"
                        :checked="item.status === 'done'"
                        :disabled="!isAdmin || busy"
                        style="width: 16px; height: 16px; margin-top: 2px; accent-color: var(--green-600); cursor: pointer; flex-shrink: 0"
                        @change.prevent="toggleItem(p, item)"
                      />
                      <span class="tiny" :style="{ textDecoration: item.status === 'done' ? 'none' : 'none', color: item.status === 'done' ? 'var(--text-2)' : 'var(--text)' }" style="line-height: 1.55">
                        {{ item.title }}
                        <span v-if="item.note" class="muted" style="display: block; margin-top: 3px">{{ item.note }}</span>
                      </span>
                    </label>
                    <div v-if="!items.length" class="tiny muted">—</div>
                  </div>
                </div>
              </div>

              <hr class="divider" />
              <div class="row between wrap" style="gap: 12px">
                <div class="tiny muted">
                  Started {{ p.started_at || '—' }} · Completed {{ p.completed_at || '—' }}
                </div>
                <div class="row" style="gap: 8px">
                  <span class="tiny muted">Items {{ p.counts.done }} of {{ p.counts.total }} done</span>
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>

      <div class="alert info mt-3">
        <AppIcon name="info" :size="16" />
        <div>
          This timeline is backed by the <span class="mono tiny">pitstops</span> and
          <span class="mono tiny">pitstop_items</span> tables — the same data the API serves at
          <span class="mono tiny">GET /api/pitstops</span>. Progress shown here is the project's own
          recorded status, not an external certification.
        </div>
      </div>
    </template>
  </div>
</template>
