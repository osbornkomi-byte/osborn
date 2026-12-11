<script setup lang="ts">
import type { HTMLAttributes } from 'vue';
import { cn } from '../../../lib/utils';

const props = defineProps<{ class?: HTMLAttributes['class'] }>();
</script>

<template>
  <div
    data-slot="sidebar-inset"
    :class="cn('relative flex min-h-screen min-w-0 flex-1 flex-col bg-[#F8FAFC]', props.class)"
  >
    <slot />
  </div>
</template>
