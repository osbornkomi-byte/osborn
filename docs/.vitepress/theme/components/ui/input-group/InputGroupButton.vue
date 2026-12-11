<script setup lang="ts">
import type { HTMLAttributes } from 'vue';
import { cn } from '../../../lib/utils';

const props = defineProps<{
  type?: 'button' | 'submit' | 'reset';
  class?: HTMLAttributes['class'];
}>();

const emit = defineEmits<{
  click: [event: MouseEvent];
}>();
</script>

<template>
  <button
    :type="props.type ?? 'button'"
    data-slot="input-group-button"
    :class="
      cn(
        'inline-flex cursor-pointer items-center justify-center gap-1.5 rounded-none px-2.5 py-1.5 text-xs font-medium text-[#475569] transition hover:bg-[#EFF6FF] hover:text-[#2563EB] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#2563EB]/30',
        props.class,
      )
    "
    @click="emit('click', $event)"
  >
    <slot />
  </button>
</template>
