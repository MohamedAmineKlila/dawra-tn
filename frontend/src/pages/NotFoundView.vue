<script setup>
// avoid-ai-design-ignore-file: K7
// K7: focus styles are global in styles/main.css. SD4d: the 'word · word' separator is the signature label style.

import { useRouter } from 'vue-router';
import Logo from '../components/Logo.vue';

const router = useRouter();
</script>

<template>
  <div style="min-height: 100vh; display: grid; place-items: center; padding: 30px; text-align: center">
    <div>
      <div style="display: flex; justify-content: center; margin-bottom: 24px">
        <Logo :size="54" />
      </div>
      <div class="mono" style="font-size: 68px; font-weight: 800; letter-spacing: -0.04em; color: var(--navy-800)">404</div>
      <h1 style="font-size: 22px; margin-top: 6px">This route doesn't exist</h1>
      <p class="subtle mt-1" style="max-width: 44ch; margin: 10px auto 0; line-height: 1.65; font-size: 14.5px">
        The page you were looking for was moved, renamed or never existed in DAWRA TN.
      </p>
      <div class="row mt-3" style="justify-content: center; gap: 10px">
        <button class="btn primary" @click="router.push('/dashboard')">Go to dashboard</button>
        <button class="btn" @click="router.back()">Go back</button>
      </div>
    </div>
  </div>
</template>
