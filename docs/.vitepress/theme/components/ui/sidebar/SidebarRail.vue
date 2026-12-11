<script setup lang="ts">
import type { HTMLAttributes } from 'vue';
import { cn } from '../../../lib/utils';
import { useSidebar } from './utils';

const props = defineProps<{ class?: HTMLAttributes['class'] }>();
const { toggleSidebar } = useSidebar();
</script>

<template>
  <button
    type="button"
    data-slot="sidebar-rail"
    aria-label="Basculer la barre latérale"
    title="Basculer la barre latérale (Ctrl+B)"
    :tabindex="-1"
    :class="
      cn(
        'absolute inset-y-0 -right-1.5 z-20 hidden w-3 cursor-col-resize bg-transparent transition-colors after:absolute after:inset-y-0 after:left-1/2 after:w-[2px] after:-translate-x-1/2 after:bg-transparent hover:after:bg-[#2563EB]/40 lg:block',
        props.class,
      )
    "
    @click="toggleSidebar"
  />
</template>
