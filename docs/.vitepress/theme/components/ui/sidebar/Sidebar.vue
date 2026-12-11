<script setup lang="ts">
import type { HTMLAttributes } from 'vue';
import {
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogOverlay,
  DialogPortal,
  DialogRoot,
  DialogTitle,
} from 'reka-ui';
import { X } from 'lucide-vue-next';
import { cn } from '../../../lib/utils';
import { SIDEBAR_WIDTH_MOBILE, useSidebar } from './utils';

const props = withDefaults(
  defineProps<{
    collapsible?: 'icon' | 'offcanvas' | 'none';
    class?: HTMLAttributes['class'];
  }>(),
  {
    collapsible: 'icon',
  },
);

const { isMobile, state, openMobile, setOpenMobile } = useSidebar();
</script>

<template>
  <!-- Mobile Drawer (Sheet via Reka UI Dialog) -->
  <DialogRoot v-if="isMobile" :open="openMobile" @update:open="setOpenMobile">
    <DialogPortal>
      <DialogOverlay
        class="fixed inset-0 z-50 bg-slate-900/35 backdrop-blur-[2px] transition-opacity"
      />
      <DialogContent
        data-slot="sidebar-mobile"
        :style="{ width: SIDEBAR_WIDTH_MOBILE }"
        class="fixed inset-y-0 left-0 z-50 flex h-full max-w-[85vw] flex-col border-r border-slate-200 bg-white text-slate-900 shadow-xl focus:outline-none"
      >
        <DialogTitle class="sr-only">Navigation OSBORN Documentation</DialogTitle>
        <DialogDescription class="sr-only">
          Menu principal de navigation de la documentation OSBORN.
        </DialogDescription>
        <DialogClose
          type="button"
          aria-label="Fermer le menu de navigation"
          class="absolute top-3.5 right-3.5 z-10 inline-flex h-8 w-8 items-center justify-center rounded-none border border-slate-200 bg-white text-slate-500 transition hover:bg-slate-50 hover:text-slate-900"
        >
          <X class="h-4 w-4" />
        </DialogClose>
        <div class="flex h-full w-full flex-col overflow-hidden">
          <slot />
        </div>
      </DialogContent>
    </DialogPortal>
  </DialogRoot>

  <!-- Desktop Collapsible Left Sidebar -->
  <aside
    v-else
    data-slot="sidebar"
    :data-state="state"
    :data-collapsible="state === 'collapsed' ? props.collapsible : ''"
    :class="
      cn(
        'group peer relative hidden shrink-0 border-r border-slate-200 bg-white text-slate-900 transition-[width] duration-200 ease-in-out lg:flex lg:flex-col',
        state === 'expanded' ? 'w-[var(--sidebar-width)]' : 'w-[var(--sidebar-width-icon)]',
        props.class,
      )
    "
  >
    <div class="sticky top-0 flex h-screen w-full flex-col overflow-hidden">
      <slot />
    </div>
  </aside>
</template>
