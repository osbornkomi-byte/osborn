<script setup lang="ts">
import type { HTMLAttributes } from 'vue';
import { cn } from '../../../lib/utils';

const props = defineProps<{ class?: HTMLAttributes['class'] }>();
</script>

<template>
  <thead data-slot="table-header" :class="cn('bg-[#F8FAFC] [&_tr]:border-b [&_tr]:border-[#E2E8F0]', props.class)">
    <slot />
  </thead>
</template>
