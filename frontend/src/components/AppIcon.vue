<script setup>
/**
 * AppIcon — the single icon set for DAWRA TN.
 * Hand-drawn 24×24 stroke icons (currentColor, 1.8 weight) so the UI never
 * leans on emoji or off-the-shelf glyph fonts. One set, one stroke, one feel.
 */
const props = defineProps({
  name: { type: String, required: true },
  size: { type: [Number, String], default: 16 },
  weight: { type: [Number, String], default: 1.8 },
});

const paths = {
  // navigation
  grid: '<rect x="3.5" y="3.5" width="7" height="7" rx="1.6"/><rect x="13.5" y="3.5" width="7" height="7" rx="1.6"/><rect x="3.5" y="13.5" width="7" height="7" rx="1.6"/><rect x="13.5" y="13.5" width="7" height="7" rx="1.6"/>',
  package: '<path d="M20.5 8.2v7.6a1.8 1.8 0 0 1-.94 1.58l-6.6 3.7a1.8 1.8 0 0 1-1.72 0l-6.6-3.7A1.8 1.8 0 0 1 3.5 15.8V8.2a1.8 1.8 0 0 1 .94-1.58l6.6-3.7a1.8 1.8 0 0 1 1.72 0l6.6 3.7A1.8 1.8 0 0 1 20.5 8.2Z"/><path d="m3.9 7 8.1 4.6L20.1 7"/><path d="M12 11.6V20.6"/>',
  route: '<circle cx="5.5" cy="18.5" r="2.3"/><circle cx="18.5" cy="5.5" r="2.3"/><path d="M7.8 18.5h4.7a3.5 3.5 0 0 0 3.5-3.5v-3a3.5 3.5 0 0 1 3.5-3.5"/><path d="m16.6 5.6 2.7-2.7 2.7 2.7" transform="translate(-2.7 2.4)"/>',
  pulse: '<path d="M3 12.5h3.8L9.4 6l4.4 12 2.4-5.5H21"/>',
  calendar: '<rect x="3.5" y="5" width="17" height="15.5" rx="2"/><path d="M3.5 10h17"/><path d="M8 3v4"/><path d="M16 3v4"/>',
  pin: '<path d="M12 21s-6.6-5.4-6.6-10.2a6.6 6.6 0 0 1 13.2 0C18.6 15.6 12 21 12 21Z"/><circle cx="12" cy="10.6" r="2.4"/>',
  database: '<ellipse cx="12" cy="6" rx="7.5" ry="3"/><path d="M4.5 6v6c0 1.66 3.36 3 7.5 3s7.5-1.34 7.5-3V6"/><path d="M4.5 12v6c0 1.66 3.36 3 7.5 3s7.5-1.34 7.5-3v-6"/>',
  chart: '<path d="M3.5 20.5h17"/><path d="M6.5 17v-4.5"/><path d="M11.5 17V8"/><path d="M16.5 17v-7.5"/>',
  flag: '<path d="M5.5 21V3.5"/><path d="M5.5 4.5h11.2l-2.3 3.7 2.3 3.7H5.5"/>',
  sliders: '<path d="M3.5 7.5h9"/><path d="M17 7.5h3.5"/><path d="M3.5 16.5h3.5"/><path d="M11.5 16.5h9"/><circle cx="14.7" cy="7.5" r="2.3"/><circle cx="9.2" cy="16.5" r="2.3"/>',

  // chrome
  menu: '<path d="M4 7h16"/><path d="M4 12h16"/><path d="M4 17h16"/>',
  bell: '<path d="M6.2 9.5a5.8 5.8 0 0 1 11.6 0c0 4.6 1.9 5.7 1.9 5.7H4.3s1.9-1.1 1.9-5.7Z"/><path d="M10 18.5a2 2 0 0 0 4 0"/>',
  user: '<circle cx="12" cy="8" r="3.6"/><path d="M5 20a7 7 0 0 1 14 0"/>',
  logout: '<path d="M9.5 4H6.5a2 2 0 0 0-2 2v12a2 2 0 0 0 2 2h3"/><path d="m14.5 8 4 4-4 4"/><path d="M18.5 12H9.5"/>',

  // status / feedback
  info: '<circle cx="12" cy="12" r="8.6"/><path d="M12 11.2v5"/><path d="M12 8h.01"/>',
  alert: '<path d="M12 4.2 2.9 19.4h18.2L12 4.2Z"/><path d="M12 10.2v4"/><path d="M12 16.8h.01"/>',
  check: '<path d="m4.8 12.6 4.9 4.9L19.4 7.2"/>',
  close: '<path d="m6.5 6.5 11 11"/><path d="m17.5 6.5-11 11"/>',
  clock: '<circle cx="12" cy="12" r="8.6"/><path d="M12 7.4V12l3.2 2"/>',

  // actions
  download: '<path d="M12 4v10.5"/><path d="m7.6 10.6 4.4 4.4 4.4-4.4"/><path d="M4.5 19.5h15"/>',
  upload: '<path d="M12 15V4.5"/><path d="M7.6 8.4 12 4l4.4 4.4"/><path d="M4.5 19.5h15"/>',
  edit: '<path d="M4 20h4.2L20 8.2 15.8 4 4 15.8V20Z"/><path d="m14.4 5.4 4.2 4.2"/>',
  plus: '<path d="M12 5v14"/><path d="M5 12h14"/>',
  search: '<circle cx="11" cy="11" r="6.4"/><path d="m15.8 15.8 4.7 4.7"/>',
  refresh: '<path d="M19.7 11.4A7.9 7.9 0 1 0 18 16.6"/><path d="M19.9 5.6v5.6h-5.6"/>',
  trash: '<path d="M4.5 6.5h15"/><path d="M9.5 6.5V4.8a1.3 1.3 0 0 1 1.3-1.3h2.4a1.3 1.3 0 0 1 1.3 1.3v1.7"/><path d="M6.5 6.5 7.3 19a1.6 1.6 0 0 0 1.6 1.5h6.2a1.6 1.6 0 0 0 1.6-1.5l.8-12.5"/><path d="M10.5 10.5v6"/><path d="M13.5 10.5v6"/>',
  filter: '<path d="M4.2 5.5h15.6l-6 7v6.2l-3.6 1.8v-8l-6-7Z"/>',
  external: '<path d="M14 4.5h5.5V10"/><path d="M19.5 4.5 11 13"/><path d="M18 13.8v4.7a2 2 0 0 1-2 2H5.5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h4.7"/>',
  'user-plus': '<circle cx="9.5" cy="8.2" r="3.6"/><path d="M3 20a6.5 6.5 0 0 1 13 0"/><path d="M18.5 7.5v6"/><path d="M15.5 10.5h6"/>',
  send: '<path d="m4 12 16-7.5-4.4 15.5-4.3-6.2L4 12Z"/><path d="M11.3 13.8 20 4.5"/>',

  // chevrons / arrows
  'chevron-left': '<path d="m14.5 6-6 6 6 6"/>',
  'chevron-right': '<path d="m9.5 6 6 6-6 6"/>',
  'chevron-down': '<path d="m6 9.5 6 6 6-6"/>',
  'chevron-up': '<path d="m6 14.5 6-6 6 6"/>',
  'arrow-right': '<path d="M4 12h15"/><path d="m13 6 6 6-6 6"/>',
  'arrow-left': '<path d="M20 12H5"/><path d="m11 6-6 6 6 6"/>',
};

const d = paths[props.name] || paths.info;
</script>

<template>
  <svg
    class="app-ico"
    :width="size"
    :height="size"
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    :stroke-width="weight"
    stroke-linecap="round"
    stroke-linejoin="round"
    aria-hidden="true"
    focusable="false"
    v-html="d"
  />
</template>
