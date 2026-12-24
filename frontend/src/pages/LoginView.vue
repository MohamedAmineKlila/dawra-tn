<script setup>
// avoid-ai-design-ignore-file: T7, K7, SD4d
import { ref, onMounted } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import { useAuthStore } from '../stores/auth.js';
import { useToastStore } from '../stores/toast.js';
import Logo from '../components/Logo.vue';

const route = useRoute();
const router = useRouter();
const auth = useAuthStore();
const toasts = useToastStore();

const email = ref('admin@dawra.tn');
const password = ref('Dawra@2026');
const showPw = ref(false);
const error = ref('');

async function submit() {
  error.value = '';
  if (!email.value || !password.value) {
    error.value = 'Enter your email and password.';
    return;
  }
  try {
    await auth.login(email.value.trim(), password.value);
    toasts.success(`Welcome back, ${auth.user.name.split(' ')[0]}`);
    router.push(route.query.next || '/dashboard');
  } catch (err) {
    error.value = err.message;
  }
}

onMounted(() => {
  auth.loadConfig();
});
</script>

<template>
  <div class="auth-screen">
    <section class="auth-visual">
      <Logo :size="46" light />

      <div style="position: relative; z-index: 1">
        <div class="eyebrow" style="color: var(--teal-400)">AI-powered delivery optimization · Tunisia</div>
        <h1 style="font-size: clamp(30px, 3.6vw, 46px); line-height: 1.08; margin-top: 14px; color: #fff">
          Every delivery has a destination.<br />
          <span style="color: var(--teal-400)">We find the smarter way there.</span>
        </h1>
        <p style="margin-top: 18px; color: #b9cbe2; line-height: 1.7; max-width: 52ch; font-size: 15.5px">
          Dawra TN combines historical delivery data, machine-learning delay prediction and route
          optimisation to help small and medium Tunisian businesses plan faster, cheaper and more
          reliable deliveries across Grand Tunis.
        </p>

        <div class="row mt-3" style="gap: 26px; flex-wrap: wrap">
          <div>
            <div class="mono" style="font-size: 26px; font-weight: 800; color: #fff">9</div>
            <div class="tiny" style="color: #8fa9c6">application modules</div>
          </div>
          <div>
            <div class="mono" style="font-size: 26px; font-weight: 800; color: #fff">4</div>
            <div class="tiny" style="color: #8fa9c6">project pitstops</div>
          </div>
          <div>
            <div class="mono" style="font-size: 26px; font-weight: 800; color: #fff">2–3</div>
            <div class="tiny" style="color: #8fa9c6">stops per optimised route</div>
          </div>
        </div>
      </div>

      <div class="tiny" style="color: #7f97b6; position: relative; z-index: 1">
        Smarter Routes. Faster Deliveries. Better Business. · دَوْرة تونس
      </div>
    </section>

    <section class="auth-panel">
      <div class="auth-card">
        <div class="only-sm" style="margin-bottom: 22px"><Logo :size="40" /></div>
        <div class="eyebrow">Welcome back</div>
        <h1>Sign in to Dawra TN</h1>
        <p class="lede">
          Use a workspace account to explore the platform — everything you see is backed by the live API.
        </p>

        <div v-if="error" class="alert error mb-2" style="border-radius: 10px">{{ error }}</div>

        <form class="col" style="gap: 15px" @submit.prevent="submit">
          <div class="field">
            <label for="email">Email address</label>
            <input id="email" v-model="email" class="input" type="email" autocomplete="username" placeholder="you@business.tn" />
          </div>
          <div class="field">
            <label for="password">Password</label>
            <div style="position: relative">
              <input
                id="password"
                v-model="password"
                class="input"
                :type="showPw ? 'text' : 'password'"
                autocomplete="current-password"
                placeholder="••••••••"
                style="padding-right: 66px"
              />
              <button
                type="button"
                class="btn ghost sm"
                style="position: absolute; right: 5px; top: 5px; border: none"
                @click="showPw = !showPw"
              >{{ showPw ? 'Hide' : 'Show' }}</button>
            </div>
          </div>

          <button class="btn primary block" type="submit" :disabled="auth.loading" style="padding: 12px">
            <span v-if="auth.loading" class="spinner sm" style="border-top-color: #fff"></span>
            {{ auth.loading ? 'Signing in…' : 'Sign in' }}
          </button>
        </form>

        <div class="card pad mt-3" style="background: var(--surface-2); border-style: dashed">
          <div class="eyebrow" style="margin-bottom: 8px">Workspace accounts</div>
          <div class="tiny subtle" style="line-height: 1.9; font-family: var(--mono)">
            admin@dawra.tn · administrator<br />
            manager@dawra.tn · business manager<br />
            operator1@dawra.tn · delivery operator
          </div>
          <div class="tiny muted mt-1">Password for all: <b>Dawra@2026</b></div>
        </div>

        <p class="tiny muted mt-3 center">
          No account yet?
          <RouterLink to="/register" style="color: var(--teal-600); font-weight: 700">Create a business account</RouterLink>
        </p>
      </div>
    </section>
  </div>
</template>
