<script setup lang="ts">
import type { HTMLAttributes } from 'vue';
import { cn } from '../../../lib/utils';

const props = withDefaults(
  defineProps<{
    align?: 'inline-start' | 'inline-end';
    class?: HTMLAttributes['class'];
  }>(),
  {
    align: 'inline-start',
  },
);
</script>

<template>
  <div
    data-slot="input-group-addon"
    :data-align="props.align"
    :class="
      cn(
        'flex shrink-0 items-center gap-1.5 text-sm text-[#64748B] select-none',
        props.align === 'inline-start' ? 'pl-3' : 'pr-2',
        props.class,
      )
    "
  >
    <slot />
  </div>
</template>
