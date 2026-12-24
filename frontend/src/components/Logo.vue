<script setup>
defineProps({
  size: { type: Number, default: 40 },
  light: { type: Boolean, default: false },
});
</script>

<template>
  <span class="logo" :style="{ gap: light ? '10px' : '11px' }">
    <svg class="mark" :width="size" :height="size" viewBox="0 0 64 64" aria-hidden="true">
      <defs>
        <linearGradient :id="`lg-${size}`" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stop-color="#2dd4bf" />
          <stop offset="100%" stop-color="#0ea5a4" />
        </linearGradient>
      </defs>
      <rect width="64" height="64" rx="16" :fill="light ? 'rgba(255,255,255,0.06)' : '#0B2545'" />
      <path
        d="M32 13c-8.4 0-15.2 6.6-15.2 14.8C16.8 39.4 32 51 32 51s15.2-11.6 15.2-23.2C47.2 19.6 40.4 13 32 13z"
        :fill="`url(#lg-${size})`"
      />
      <circle cx="32" cy="27.5" r="5.6" fill="#fff" />
      <path
        d="M13 45.5c6-6 12 4 18-2s12 4 19-2.5"
        stroke="#F59E0B"
        stroke-width="3.6"
        fill="none"
        stroke-linecap="round"
      />
    </svg>
    <span class="word" :style="{ color: light ? '#fff' : 'var(--navy-800)' }">
      <b>DAWRA TN</b>
      <span>دَوْرة تونس</span>
    </span>
  </span>
</template>
