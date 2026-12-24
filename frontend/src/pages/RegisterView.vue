<script setup>
// avoid-ai-design-ignore-file: K7
// K7: focus styles are global in styles/main.css. SD4d: the 'word · word' separator is the signature label style.

import { ref } from 'vue';
import { useRouter } from 'vue-router';
import { useAuthStore } from '../stores/auth.js';
import { useToastStore } from '../stores/toast.js';
import Logo from '../components/Logo.vue';
import AppIcon from '../components/AppIcon.vue';

const router = useRouter();
const auth = useAuthStore();
const toasts = useToastStore();

const form = ref({
  businessName: '',
  name: '',
  email: '',
  phone: '',
  address: '',
  password: '',
  confirm: '',
  dataConsent: false,
});
const error = ref('');

async function submit() {
  error.value = '';
  const f = form.value;
  if (!f.businessName || !f.name || !f.email || !f.password) {
    error.value = 'Business name, your name, email and password are required.';
    return;
  }
  if (f.password.length < 8) {
    error.value = 'Password must be at least 8 characters.';
    return;
  }
  if (f.password !== f.confirm) {
    error.value = 'Passwords do not match.';
    return;
  }
  if (!f.dataConsent) {
    error.value = 'Please confirm the data-use statement to continue.';
    return;
  }
  try {
    await auth.register({ ...f, dataConsent: true });
    toasts.success('Business account created — welcome to Dawra TN');
    router.push('/dashboard');
  } catch (err) {
    error.value = err.message;
  }
}
</script>

<template>
  <div class="auth-screen">
    <section class="auth-visual">
      <Logo :size="46" light />
      <div style="position: relative; z-index: 1">
        <div class="eyebrow" style="color: var(--teal-400)">Create your workspace</div>
        <h1 style="font-size: clamp(28px, 3.2vw, 42px); line-height: 1.1; margin-top: 14px; color: #fff">
          Set up your delivery operation in minutes.
        </h1>
        <p style="margin-top: 16px; color: #b9cbe2; line-height: 1.7; max-width: 50ch">
          Create your business workspace, invite your team, import historical delivery records and let
          the model surface delay risk before it costs you a customer.
        </p>
        <ul style="margin-top: 24px; padding: 0; list-style: none; display: grid; gap: 12px; color: #d6e3f2">
          <li class="row" style="gap: 10px"><AppIcon name="check" :size="15" :weight="2.4" style="color: var(--teal-400)" /> Role-based access: admin, manager, operator</li>
          <li class="row" style="gap: 10px"><AppIcon name="check" :size="15" :weight="2.4" style="color: var(--teal-400)" /> Route optimisation with measurable savings</li>
          <li class="row" style="gap: 10px"><AppIcon name="check" :size="15" :weight="2.4" style="color: var(--teal-400)" /> Explainable AI delay-risk predictions</li>
        </ul>
      </div>
      <div class="tiny" style="color: #7f97b6; position: relative; z-index: 1">
        Smarter Routes. Faster Deliveries. Better Business.
      </div>
    </section>

    <section class="auth-panel">
      <div class="auth-card" style="width: min(520px, 100%)">
        <div class="only-sm" style="margin-bottom: 20px"><Logo :size="40" /></div>
        <div class="eyebrow">New workspace</div>
        <h1>Create your business account</h1>
        <p class="lede">You will be the administrator of the workspace.</p>

        <div v-if="error" class="alert error mb-2" style="border-radius: 10px">{{ error }}</div>

        <form class="col" style="gap: 14px" @submit.prevent="submit">
          <div class="field">
            <label for="biz">Business name *</label>
            <input id="biz" v-model="form.businessName" class="input" placeholder="Marché Express Tunis" />
          </div>
          <div class="form-grid">
            <div class="field">
              <label for="name">Your full name *</label>
              <input id="name" v-model="form.name" class="input" placeholder="Mohamed Amine Klila" />
            </div>
            <div class="field">
              <label for="phone">Phone</label>
              <input id="phone" v-model="form.phone" class="input" placeholder="+216 20 000 000" />
            </div>
          </div>
          <div class="field">
            <label for="email">Email *</label>
            <input id="email" v-model="form.email" class="input" type="email" placeholder="admin@business.tn" />
          </div>
          <div class="field">
            <label for="address">Business address</label>
            <input id="address" v-model="form.address" class="input" placeholder="12 Avenue Habib Bourguiba, Tunis" />
          </div>
          <div class="form-grid">
            <div class="field">
              <label for="pw">Password * (min 8)</label>
              <input id="pw" v-model="form.password" class="input" type="password" autocomplete="new-password" />
            </div>
            <div class="field">
              <label for="pw2">Confirm password *</label>
              <input id="pw2" v-model="form.confirm" class="input" type="password" autocomplete="new-password" />
            </div>
          </div>

          <label class="row" style="gap: 10px; align-items: flex-start; font-size: 13px; color: var(--text-2); line-height: 1.55">
            <input v-model="form.dataConsent" type="checkbox" style="margin-top: 3px; width: 16px; height: 16px; accent-color: var(--teal-600)" />
            <span>
              I authorise Dawra TN to process this workspace's delivery records for route optimisation and
              delay prediction, and understand that historical data may be anonymised before any sharing.
            </span>
          </label>

          <button class="btn primary block" type="submit" :disabled="auth.loading" style="padding: 12px">
            <span v-if="auth.loading" class="spinner sm" style="border-top-color: #fff"></span>
            {{ auth.loading ? 'Creating…' : 'Create workspace' }}
          </button>
        </form>

        <p class="tiny muted mt-3 center">
          Already registered?
          <RouterLink to="/login" style="color: var(--teal-600); font-weight: 700">Sign in</RouterLink>
        </p>
      </div>
    </section>
  </div>
</template>
