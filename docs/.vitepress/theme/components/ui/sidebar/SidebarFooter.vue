<script setup lang="ts">
import type { HTMLAttributes } from 'vue';
import { cn } from '../../../lib/utils';

const props = defineProps<{ class?: HTMLAttributes['class'] }>();
</script>

<template>
  <div data-slot="sidebar-footer" :class="cn('flex flex-col gap-2 border-t border-slate-200 p-3', props.class)">
    <slot />
  </div>
</template>
