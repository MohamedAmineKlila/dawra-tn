import { defineStore } from 'pinia';

let seq = 0;

export const useToastStore = defineStore('toast', {
  state: () => ({ items: [] }),
  actions: {
    push(message, kind = 'info', ttl = 4200) {
      const id = ++seq;
      this.items.push({ id, message, kind });
      setTimeout(() => this.dismiss(id), ttl);
      return id;
    },
    success(m) { return this.push(m, 'success'); },
    error(m) { return this.push(m, 'error', 6000); },
    warn(m) { return this.push(m, 'warn', 5200); },
    dismiss(id) {
      this.items = this.items.filter((t) => t.id !== id);
    },
  },
});
