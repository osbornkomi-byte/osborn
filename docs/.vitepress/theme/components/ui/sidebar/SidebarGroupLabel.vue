<script setup lang="ts">
import type { HTMLAttributes } from 'vue';
import { cn } from '../../../lib/utils';
import { useSidebar } from './utils';

const props = defineProps<{ class?: HTMLAttributes['class'] }>();
const { state, isMobile } = useSidebar();
</script>

<template>
  <div
    v-show="isMobile || state === 'expanded'"
    data-slot="sidebar-group-label"
    :class="
      cn(
        'flex h-7 shrink-0 items-center px-2.5 text-[11px] font-semibold tracking-wider text-slate-400 uppercase select-none',
        props.class,
      )
    "
  >
    <slot />
  </div>
</template>
