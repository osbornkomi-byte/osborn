<script setup lang="ts">
import type { HTMLAttributes } from 'vue';
import { PanelLeft, PanelLeftClose, PanelLeftOpen } from 'lucide-vue-next';
import { cn } from '../../../lib/utils';
import { useSidebar } from './utils';

const props = defineProps<{ class?: HTMLAttributes['class'] }>();
const { state, isMobile, toggleSidebar } = useSidebar();
</script>

<template>
  <button
    type="button"
    data-slot="sidebar-trigger"
    :aria-label="
      isMobile
        ? 'Ouvrir ou fermer le menu de navigation'
        : state === 'expanded'
          ? 'Réduire la barre latérale'
          : 'Développer la barre latérale'
    "
    :title="
      isMobile
        ? 'Ouvrir le menu'
        : state === 'expanded'
          ? 'Réduire la barre latérale (Ctrl+B)'
          : 'Développer la barre latérale (Ctrl+B)'
    "
    :class="
      cn(
        'inline-flex h-8 w-8 shrink-0 cursor-pointer items-center justify-center rounded-none border border-slate-200 bg-white text-slate-600 transition hover:border-slate-300 hover:bg-slate-50 hover:text-slate-900 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#2563EB]/40',
        props.class,
      )
    "
    @click="toggleSidebar"
  >
    <PanelLeft v-if="isMobile" class="h-4 w-4" />
    <PanelLeftClose v-else-if="state === 'expanded'" class="h-4 w-4" />
    <PanelLeftOpen v-else class="h-4 w-4" />
  </button>
</template>
