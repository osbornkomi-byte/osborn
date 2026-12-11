<script setup lang="ts">
import type { HTMLAttributes } from 'vue';
import { cn } from '../../../lib/utils';

const props = defineProps<{ class?: HTMLAttributes['class'] }>();
</script>

<template>
  <tr
    data-slot="table-row"
    :class="cn('border-b border-[#E2E8F0] transition-colors hover:bg-[#F8FAFC]/80', props.class)"
  >
    <slot />
  </tr>
</template>
