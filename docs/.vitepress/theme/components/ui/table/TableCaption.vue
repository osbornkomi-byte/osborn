<script setup lang="ts">
import type { HTMLAttributes } from 'vue';
import { cn } from '../../../lib/utils';

const props = defineProps<{ class?: HTMLAttributes['class'] }>();
</script>

<template>
  <caption data-slot="table-caption" :class="cn('mt-3 text-left text-xs text-[#64748B]', props.class)">
    <slot />
  </caption>
</template>
