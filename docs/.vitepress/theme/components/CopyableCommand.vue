<script setup lang="ts">
import { ref } from 'vue';
import { AlertCircle, Check, Copy, Terminal } from 'lucide-vue-next';

const props = withDefaults(
  defineProps<{
    command: string;
    label?: string;
    description?: string;
  }>(),
  {
    label: 'PowerShell / Bash',
  },
);

const status = ref<'idle' | 'copied' | 'error'>('idle');
let resetTimer: ReturnType<typeof setTimeout> | null = null;

async function copyCommand() {
  if (resetTimer) clearTimeout(resetTimer);

  try {
    if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(props.command);
    } else if (typeof document !== 'undefined') {
      const textarea = document.createElement('textarea');
      textarea.value = props.command;
      textarea.setAttribute('readonly', '');
      textarea.style.position = 'fixed';
      textarea.style.opacity = '0';
      document.body.appendChild(textarea);
      textarea.select();
      const succeeded = document.execCommand('copy');
      document.body.removeChild(textarea);
      if (!succeeded) throw new Error('Clipboard fallback copy failed');
    } else {
      throw new Error('Clipboard API unavailable');
    }

    status.value = 'copied';
  } catch (error) {
    console.error('Impossible de copier la commande :', error);
    status.value = 'error';
  }

  resetTimer = setTimeout(() => {
    status.value = 'idle';
  }, 1800);
}
</script>

<template>
  <div class="my-4 overflow-hidden rounded-none border border-[#E2E8F0] bg-[#FFFFFF] shadow-xs">
    <div class="flex items-center justify-between gap-3 border-b border-[#E2E8F0] bg-[#F8FAFC] px-4 py-2.5">
      <div class="flex min-w-0 items-center gap-2 text-xs font-semibold text-[#64748B]">
        <Terminal class="h-3.5 w-3.5 shrink-0 text-[#2563EB]" />
        <span class="truncate">{{ props.label }}</span>
        <span v-if="props.description" class="hidden truncate font-normal text-[#64748B] sm:inline">
          · {{ props.description }}
        </span>
      </div>

      <button
        type="button"
        class="inline-flex shrink-0 cursor-pointer items-center gap-1.5 rounded-none border px-2.5 py-1 text-xs font-semibold transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#2563EB]/30"
        :class="
          status === 'copied'
            ? 'border-[#BBF7D0] bg-[#F0FDF4] text-[#16A34A]'
            : status === 'error'
              ? 'border-[#FDE68A] bg-[#FFFBEB] text-[#D97706]'
              : 'border-[#E2E8F0] bg-[#FFFFFF] text-[#2563EB] hover:border-[#BFDBFE] hover:bg-[#EFF6FF]'
        "
        :aria-label="`Copier la commande : ${props.command}`"
        @click="copyCommand"
      >
        <Check v-if="status === 'copied'" class="h-3.5 w-3.5" />
        <AlertCircle v-else-if="status === 'error'" class="h-3.5 w-3.5" />
        <Copy v-else class="h-3.5 w-3.5" />
        <span>
          {{ status === 'copied' ? 'Copié !' : status === 'error' ? 'Échec' : 'Copier' }}
        </span>
      </button>
    </div>

    <pre class="hide-scrollbar m-0 overflow-x-auto bg-[#FFFFFF] px-4 py-3.5 font-mono text-[13.5px] leading-relaxed text-[#0F172A]"><code class="bg-transparent p-0 text-[#0F172A]">{{ props.command }}</code></pre>
  </div>
</template>
