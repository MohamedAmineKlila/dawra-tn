<script setup>
import { ref, watch, onMounted, onUnmounted, nextTick } from 'vue';
import {
  Chart,
  LineController,
  BarController,
  DoughnutController,
  PieController,
  ScatterController,
  CategoryScale,
  LinearScale,
  PointElement,
  LineElement,
  BarElement,
  ArcElement,
  Tooltip,
  Legend,
  Filler,
} from 'chart.js';

Chart.register(
  LineController, BarController, DoughnutController, PieController, ScatterController,
  CategoryScale, LinearScale, PointElement, LineElement, BarElement, ArcElement,
  Tooltip, Legend, Filler
);

const NAVY = '#0B2545';
const TEAL = '#0EA5A4';
const TEAL_LIGHT = '#5EEAD4';
const AMBER = '#F59E0B';
const RED = '#EF4444';
const GREEN = '#22C55E';
const BLUE = '#3B82F6';
const PURPLE = '#8B5CF6';
const GRID = 'rgba(15, 23, 42, 0.07)';
const TICK = '#7c8aa0';

Chart.defaults.font.family = "'Outfit', system-ui, sans-serif";
Chart.defaults.font.size = 12;
Chart.defaults.color = TICK;

const props = defineProps({
  type: { type: String, default: 'line' },
  labels: { type: Array, default: () => [] },
  datasets: { type: Array, default: () => [] },
  height: { type: [Number, String], default: 260 },
  stacked: Boolean,
  legend: { type: Boolean, default: true },
  unit: { type: String, default: '' },
  max: { type: Number, default: undefined },
  horizontal: Boolean,
  options: { type: Object, default: () => ({}) },
  palette: { type: Array, default: () => [TEAL, NAVY, AMBER, BLUE, GREEN, PURPLE, RED] },
});

const canvas = ref(null);
let chart = null;

function buildOptions() {
  const palette = props.palette;
  const isDoughnut = props.type === 'doughnut' || props.type === 'pie';

  return {
    responsive: true,
    maintainAspectRatio: false,
    interaction: { mode: 'index', intersect: false },
    plugins: {
      legend: {
        display: props.legend,
        position: 'bottom',
        labels: { usePointStyle: true, pointStyle: 'circle', boxWidth: 7, padding: 16, color: '#475569', font: { size: 12, weight: 600 } },
      },
      tooltip: {
        backgroundColor: NAVY,
        padding: 11,
        cornerRadius: 10,
        titleFont: { size: 12.5, weight: 700 },
        bodyFont: { size: 12.5 },
        displayColors: true,
        boxPadding: 4,
        callbacks: {
          label: (ctx) => {
            const v = ctx.parsed.y ?? ctx.parsed ?? ctx.raw;
            const label = ctx.dataset.label ? `${ctx.dataset.label}: ` : '';
            return `${label}${typeof v === 'number' ? Math.round(v * 100) / 100 : v}${props.unit}`;
          },
        },
      },
    },
    scales: isDoughnut
      ? {}
      : {
          x: {
            stacked: props.stacked,
            grid: { display: false },
            border: { display: false },
            ticks: { color: TICK, maxRotation: 0, autoSkip: true, maxTicksLimit: 9, font: { size: 11.5, weight: 600 } },
          },
          y: {
            stacked: props.stacked,
            beginAtZero: true,
            max: props.max,
            grid: { color: GRID, drawTicks: false },
            border: { display: false },
            ticks: { color: TICK, padding: 8, font: { size: 11.5, weight: 600 } },
          },
        },
    indexAxis: props.horizontal ? 'y' : 'x',
    ...props.options,
  };
}

function render() {
  if (!canvas.value) return;
  const ctx = canvas.value.getContext('2d');
  const datasets = props.datasets.map((d, i) => {
    const color = d.color || props.palette[i % props.palette.length];
    if (props.type === 'line') {
      return {
        tension: 0.38,
        borderWidth: 2.6,
        pointRadius: 0,
        pointHoverRadius: 5,
        pointBackgroundColor: color,
        fill: d.fill ?? false,
        backgroundColor: (context) => {
          const { ctx: c, chartArea } = context.chart;
          if (!chartArea) return 'transparent';
          const g = c.createLinearGradient(0, chartArea.top, 0, chartArea.bottom);
          g.addColorStop(0, `${color}55`);
          g.addColorStop(1, `${color}05`);
          return g;
        },
        ...d,
      };
    }
    if (props.type === 'doughnut' || props.type === 'pie') {
      return { borderWidth: 0, hoverOffset: 8, ...d };
    }
    return { borderRadius: 7, borderSkipped: false, maxBarThickness: 34, ...d };
  });

  if (chart) chart.destroy();
  chart = new Chart(ctx, {
    type: props.type,
    data: { labels: props.labels, datasets },
    options: buildOptions(),
  });
}

onMounted(() => nextTick(render));
watch(() => [props.labels, props.datasets, props.type, props.stacked, props.max], () => nextTick(render), { deep: true });
onUnmounted(() => chart?.destroy());
</script>

<template>
  <div class="chart-box" :style="{ height: `${height}px` }">
    <canvas ref="canvas"></canvas>
  </div>
</template>
