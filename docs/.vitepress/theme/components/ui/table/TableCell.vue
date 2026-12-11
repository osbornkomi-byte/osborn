<script setup lang="ts">
import type { HTMLAttributes } from 'vue';
import { cn } from '../../../lib/utils';

const props = defineProps<{ class?: HTMLAttributes['class'] }>();
</script>

<template>
  <td
    data-slot="table-cell"
    :class="cn('px-4 py-3.5 align-middle text-[13.5px] leading-relaxed text-[#0F172A]', props.class)"
  >
    <slot />
  </td>
</template>
