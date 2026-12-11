<script setup lang="ts">
import type { HTMLAttributes } from 'vue';
import { cn } from '../../../lib/utils';

const props = defineProps<{ class?: HTMLAttributes['class'] }>();
</script>

<template>
  <span data-slot="input-group-text" :class="cn('inline-flex items-center text-xs font-medium text-[#64748B]', props.class)">
    <slot />
  </span>
</template>
