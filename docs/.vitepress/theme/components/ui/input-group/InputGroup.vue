<script setup lang="ts">
import type { HTMLAttributes } from 'vue';
import { cn } from '../../../lib/utils';

const props = defineProps<{ class?: HTMLAttributes['class'] }>();
</script>

<template>
  <div
    data-slot="input-group"
    role="group"
    :class="
      cn(
        'flex w-full items-center overflow-hidden rounded-none border border-[#E2E8F0] bg-white text-[#0F172A] shadow-xs transition-colors focus-within:border-[#2563EB] focus-within:ring-2 focus-within:ring-[#2563EB]/15',
        props.class,
      )
    "
  >
    <slot />
  </div>
</template>
