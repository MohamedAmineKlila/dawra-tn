<script setup>
// avoid-ai-design-ignore-file: T7 — Outfit is loaded in index.html for the whole app
import { ref, computed, watch, onMounted, nextTick } from 'vue';
import { useAuthStore } from '../stores/auth.js';

/**
 * MapView — Google Maps when a GOOGLE_MAPS_API_KEY is configured, otherwise a
 * clearly-labelled DEMO map of Grand Tunis drawn from real coordinates.
 * The active mode is always shown in the top-left badge, so the UI never
 * pretends Google Maps is live when it is not.
 */
const props = defineProps({
  markers: { type: Array, default: () => [] }, // {lat,lng,label,kind}
  route: { type: Array, default: () => [] },   // ordered [{lat,lng,label}]
  origin: { type: Object, default: null },     // {lat,lng,label}
  height: { type: Number, default: 420 },
  showLegend: { type: Boolean, default: true },
});

const auth = useAuthStore();
const host = ref(null);
const mode = ref('demo');
let gmap = null;
let overlays = [];

const COLOR = { stop: '#0EA5A4', origin: '#0B2545', delayed: '#EF4444', delivered: '#22C55E', scheduled: '#F59E0B' };

// ---- demo projection -------------------------------------------------------
const BOX = { latMin: 36.69, latMax: 36.96, lngMin: 9.94, lngMax: 10.46 };
const VB = { w: 1000, h: 640 };
const project = (lat, lng) => ({
  x: ((lng - BOX.lngMin) / (BOX.lngMax - BOX.lngMin)) * VB.w,
  y: ((BOX.latMax - lat) / (BOX.latMax - BOX.latMin)) * VB.h,
});

const DISTRICTS = [
  ['Tunis', 36.8065, 10.1815], ['Ariana', 36.8625, 10.1956], ['Ben Arous', 36.7533, 10.2189],
  ['Manouba', 36.8081, 10.0972], ['Radès', 36.7747, 10.2722], ['Ben Salem', 36.8539, 10.1467],
  ['Ettadhamen', 36.8428, 10.1736], ['Megrine', 36.85, 10.23], ['Cherguia', 36.7933, 10.245],
  ['El Ouedina', 36.79, 10.145], ['La Marsa', 36.8781, 10.3247], ['Gammarth', 36.8556, 10.3306],
  ['Le Bardo', 36.8092, 10.1356], ['Sidi Bou Saïd', 36.8689, 10.3414], ['Carthage', 36.8533, 10.3283],
  ['El Manar', 36.8356, 10.1794], ['Ennasr', 36.8606, 10.1589], ['Jbel El Oust', 36.7931, 10.1119],
].map(([name, lat, lng]) => ({ name, ...project(lat, lng) }));

const coast = [
  [36.955, 9.94], [36.945, 10.05], [36.925, 10.13], [36.9, 10.2],
  [36.885, 10.26], [36.876, 10.31], [36.86, 10.345], [36.83, 10.39], [36.79, 10.44], [36.77, 10.46],
].map(([lat, lng]) => project(lat, lng));
const seaPath = `M ${coast.map((p) => `${p.x.toFixed(1)} ${p.y.toFixed(1)}`).join(' L ')} L ${VB.w} 0 L 0 0 Z`;

const roads = [
  [[36.8065, 10.1815], [36.8625, 10.1956]],
  [[36.8065, 10.1815], [36.7533, 10.2189]],
  [[36.8065, 10.1815], [36.8081, 10.0972]],
  [[36.8065, 10.1815], [36.8781, 10.3247]],
  [[36.8065, 10.1815], [36.7747, 10.2722]],
  [[36.8625, 10.1956], [36.85, 10.23]],
  [[36.8625, 10.1956], [36.8606, 10.1589]],
  [[36.8781, 10.3247], [36.8689, 10.3414]],
  [[36.8081, 10.0972], [36.8092, 10.1356]],
  [[36.7533, 10.2189], [36.7747, 10.2722]],
  [[36.8428, 10.1736], [36.8625, 10.1956]],
  [[36.7933, 10.245], [36.7747, 10.2722]],
].map((pair) => pair.map(([lat, lng]) => project(lat, lng)));

const demoRoutePoints = computed(() => {
  const pts = [];
  if (props.origin) pts.push(project(props.origin.lat, props.origin.lng));
  for (const s of props.route) pts.push(project(s.lat, s.lng));
  return pts;
});
const demoRoutePath = computed(() =>
  demoRoutePoints.value.length > 1
    ? 'M ' + demoRoutePoints.value.map((p) => `${p.x.toFixed(1)} ${p.y.toFixed(1)}`).join(' L ')
    : ''
);

const demoStops = computed(() =>
  props.route.map((s, i) => ({ ...project(s.lat, s.lng), label: s.label || `Stop ${i + 1}`, n: i + 1, kind: s.kind || 'stop' }))
);
const demoMarkers = computed(() => props.markers.map((m) => ({ ...project(m.lat, m.lng), label: m.label, kind: m.kind || 'stop' })));

// ---- google maps -----------------------------------------------------------
function loadGoogle() {
  return new Promise((resolve, reject) => {
    if (window.google?.maps) return resolve(window.google.maps);
    const key = auth.config?.maps?.browserKey;
    if (!key) return reject(new Error('no key'));
    const s = document.createElement('script');
    s.src = `https://maps.googleapis.com/maps/api/js?key=${encodeURIComponent(key)}`;
    s.async = true;
    s.onload = () => resolve(window.google.maps);
    s.onerror = () => reject(new Error('failed to load Google Maps'));
    document.head.appendChild(s);
  });
}

async function renderGoogle() {
  const maps = await loadGoogle();
  const center = props.origin
    ? { lat: props.origin.lat, lng: props.origin.lng }
    : { lat: 36.8065, lng: 10.1815 };
  gmap = new maps.Map(host.value, { center, zoom: 11, mapTypeId: 'roadmap', disableDefaultUI: false, zoomControl: true });
  overlays = [];
  const info = new maps.InfoWindow();

  const addMarker = (p, color, label) => {
    const m = new maps.Marker({
      position: { lat: p.lat, lng: p.lng },
      map: gmap,
      label: label ? { text: label, color: '#fff', fontSize: '11px', fontWeight: '700' } : undefined,
      icon: {
        path: maps.SymbolPath.CIRCLE,
        scale: 11,
        fillColor: color,
        fillOpacity: 1,
        strokeColor: '#fff',
        strokeWeight: 2.5,
      },
    });
    m.addListener('click', () => {
      info.setContent(`<div style="font-family:Outfit,sans-serif;font-size:13px"><b>${p.label || label || 'Stop'}</b></div>`);
      info.open(gmap, m);
    });
    overlays.push(m);
  };

  if (props.origin) addMarker(props.origin, COLOR.origin, '⌂');
  for (const m of props.markers) addMarker(m, COLOR[m.kind] || COLOR.stop);
  demoStops.value.forEach((s, i) => {
    const src = props.route[i];
    addMarker(src, COLOR[src.kind] || COLOR.stop, String(i + 1));
  });

  if (props.route.length > 1) {
    const pathPoints = [
      ...(props.origin ? [props.origin] : []),
      ...props.route,
    ].map((p) => ({ lat: p.lat, lng: p.lng }));
    const line = new maps.Polyline({
      path: pathPoints,
      geodesic: true,
      strokeColor: '#0EA5A4',
      strokeOpacity: 0.95,
      strokeWeight: 5,
      map: gmap,
    });
    overlays.push(line);
    const bounds = new maps.LatLngBounds();
    pathPoints.forEach((p) => bounds.extend(p));
    gmap.fitBounds(bounds, 46);
  }
}

function clearOverlays() {
  overlays.forEach((o) => o.setMap?.(null));
  overlays = [];
}

async function render() {
  mode.value = auth.config?.maps?.mode === 'google' && auth.config?.maps?.browserKey ? 'google' : 'demo';
  if (mode.value === 'google' && host.value) {
    try {
      await nextTick();
      await renderGoogle();
      return;
    } catch {
      mode.value = 'demo';
    }
  }
}

onMounted(render);
watch(() => [props.route, props.markers, props.origin, auth.config], () => {
  if (mode.value === 'google') {
    clearOverlays();
    render();
  }
}, { deep: true });
</script>

<template>
  <div class="map-frame" :style="{ height: `${height}px` }">
    <div class="map-badge">
      <span class="dot" :style="{ background: mode === 'google' ? '#22c55e' : '#f59e0b' }"></span>
      {{ mode === 'google' ? 'Google Maps — live' : 'Demo map · Grand Tunis (no Google Maps key)' }}
    </div>

    <!-- ============ Google mode ============ -->
    <div v-show="mode === 'google'" ref="host" style="width: 100%; height: 100%"></div>

    <!-- ============ Demo mode ============ -->
    <svg
      v-if="mode === 'demo'"
      :viewBox="`0 0 ${VB.w} ${VB.h}`"
      preserveAspectRatio="xMidYMid slice"
      style="width: 100%; height: 100%; display: block"
      role="img"
      aria-label="Stylised map of Grand Tunis showing delivery stops and the optimised route"
    >
      <defs>
        <linearGradient id="land" x1="0" y1="0" x2="0.6" y2="1">
          <stop offset="0%" stop-color="#f2f6fb" />
          <stop offset="100%" stop-color="#e6edf6" />
        </linearGradient>
        <linearGradient id="sea" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stop-color="#cfe6f6" />
          <stop offset="100%" stop-color="#b9dbf2" />
        </linearGradient>
        <pattern id="grid" width="40" height="40" patternUnits="userSpaceOnUse">
          <path d="M40 0H0V40" fill="none" stroke="rgba(11,37,69,0.05)" stroke-width="1" />
        </pattern>
        <filter id="soft" x="-30%" y="-30%" width="160%" height="160%">
          <feDropShadow dx="0" dy="3" stdDeviation="5" flood-color="#0b2545" flood-opacity="0.22" />
        </filter>
      </defs>

      <rect width="100%" height="100%" fill="url(#land)" />
      <rect width="100%" height="100%" fill="url(#grid)" />
      <path :d="seaPath" fill="url(#sea)" />
      <text x="760" y="70" fill="#5f93b8" font-size="26" font-weight="700" font-family="Outfit, sans-serif" opacity="0.85" letter-spacing="4">
        GULF OF TUNIS
      </text>

      <!-- roads -->
      <g stroke="#c9d6e6" stroke-width="6" stroke-linecap="round" fill="none" opacity="0.9">
        <path v-for="(r, i) in roads" :key="`r${i}`" :d="`M ${r[0].x} ${r[0].y} L ${r[1].x} ${r[1].y}`" />
      </g>

      <!-- district labels -->
      <g v-for="d in DISTRICTS" :key="d.name">
        <circle :cx="d.x" :cy="d.y" r="3.4" fill="#94a7bd" />
        <text :x="d.x + 7" :y="d.y + 4" font-size="13" fill="#7c8aa0" font-family="Outfit, sans-serif" font-weight="600">
          {{ d.name }}
        </text>
      </g>

      <!-- route -->
      <path v-if="demoRoutePath" :d="demoRoutePath" fill="none" stroke="#0b2545" stroke-opacity="0.18" stroke-width="12" stroke-linecap="round" stroke-linejoin="round" />
      <path v-if="demoRoutePath" :d="demoRoutePath" fill="none" stroke="#0EA5A4" stroke-width="5.5" stroke-linecap="round" stroke-linejoin="round" stroke-dasharray="1 0" />

      <!-- origin -->
      <g v-if="origin" :transform="`translate(${project(origin.lat, origin.lng).x}, ${project(origin.lat, origin.lng).y})`" filter="url(#soft)">
        <rect x="-13" y="-13" width="26" height="26" rx="8" fill="#0B2545" stroke="#fff" stroke-width="3" />
        <text x="0" y="5" text-anchor="middle" font-size="14" fill="#fff">⌂</text>
      </g>

      <!-- ordered stops -->
      <g v-for="s in demoStops" :key="`s${s.n}`" :transform="`translate(${s.x}, ${s.y})`" filter="url(#soft)">
        <circle r="15" :fill="COLOR[s.kind] || COLOR.stop" stroke="#fff" stroke-width="3.5" />
        <text y="5" text-anchor="middle" font-size="15" font-weight="800" fill="#fff" font-family="Outfit, sans-serif">{{ s.n }}</text>
        <text y="34" text-anchor="middle" font-size="12.5" font-weight="700" fill="#0b2545" font-family="Outfit, sans-serif">
          {{ (s.label || '').split('–')[0].trim().slice(0, 16) }}
        </text>
      </g>

      <!-- extra markers -->
      <g v-for="(m, i) in demoMarkers" :key="`m${i}`" :transform="`translate(${m.x}, ${m.y})`">
        <circle r="8" :fill="COLOR[m.kind] || COLOR.stop" stroke="#fff" stroke-width="3" />
        <title>{{ m.label }}</title>
      </g>
    </svg>

    <div v-if="showLegend" class="map-legend">
      <div class="item"><span class="swatch" style="background: #0b2545"></span> Depot / origin</div>
      <div class="item"><span class="swatch" style="background: #0ea5a4"></span> Optimised stop sequence</div>
      <div class="item"><span class="swatch" style="background: #ef4444"></span> Delayed</div>
      <div class="item"><span class="swatch" style="background: #22c55e"></span> Delivered</div>
    </div>
  </div>
</template>
