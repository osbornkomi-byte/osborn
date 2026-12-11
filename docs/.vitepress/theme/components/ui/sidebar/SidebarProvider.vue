<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, provide, ref, type HTMLAttributes } from 'vue';
import { TooltipProvider } from 'reka-ui';
import { cn } from '../../../lib/utils';
import {
  SIDEBAR_KEYBOARD_SHORTCUT,
  SIDEBAR_WIDTH,
  SIDEBAR_WIDTH_ICON,
  SidebarContextKey,
} from './utils';

const props = withDefaults(
  defineProps<{
    defaultOpen?: boolean;
    storageKey?: string;
    class?: HTMLAttributes['class'];
  }>(),
  {
    defaultOpen: true,
    storageKey: 'osborn-sidebar',
  },
);

const open = ref<boolean>(props.defaultOpen);
const openMobile = ref<boolean>(false);
const isMobile = ref<boolean>(false);

function setOpen(value: boolean) {
  open.value = value;
  if (typeof window !== 'undefined' && props.storageKey) {
    try {
      window.localStorage.setItem(props.storageKey, value ? 'expanded' : 'collapsed');
    } catch {
      // Ignore storage failures in restricted browser contexts.
    }
  }
}

function setOpenMobile(value: boolean) {
  openMobile.value = value;
}

function toggleSidebar() {
  if (isMobile.value) {
    setOpenMobile(!openMobile.value);
  } else {
    setOpen(!open.value);
  }
}

const state = computed<'expanded' | 'collapsed'>(() => (open.value ? 'expanded' : 'collapsed'));

let mediaQuery: MediaQueryList | null = null;

function handleViewportChange(event: MediaQueryListEvent | MediaQueryList) {
  isMobile.value = event.matches;
  if (!event.matches) {
    openMobile.value = false;
  }
}

function handleKeyDown(event: KeyboardEvent) {
  if (
    event.key.toLowerCase() === SIDEBAR_KEYBOARD_SHORTCUT &&
    (event.metaKey || event.ctrlKey)
  ) {
    event.preventDefault();
    toggleSidebar();
  }
}

onMounted(() => {
  if (typeof window === 'undefined') return;

  if (props.storageKey) {
    try {
      const saved = window.localStorage.getItem(props.storageKey);
      if (saved === 'collapsed') open.value = false;
      else if (saved === 'expanded') open.value = true;
    } catch {
      // Ignore storage access errors.
    }
  }

  mediaQuery = window.matchMedia('(max-width: 1023px)');
  handleViewportChange(mediaQuery);
  mediaQuery.addEventListener('change', handleViewportChange);
  window.addEventListener('keydown', handleKeyDown);
});

onBeforeUnmount(() => {
  mediaQuery?.removeEventListener('change', handleViewportChange);
  if (typeof window !== 'undefined') {
    window.removeEventListener('keydown', handleKeyDown);
  }
});

provide(SidebarContextKey, {
  state,
  open,
  setOpen,
  openMobile,
  setOpenMobile,
  isMobile,
  toggleSidebar,
});
</script>

<template>
  <TooltipProvider :delay-duration="120">
    <div
      data-slot="sidebar-wrapper"
      :data-state="state"
      :style="{
        '--sidebar-width': SIDEBAR_WIDTH,
        '--sidebar-width-icon': SIDEBAR_WIDTH_ICON,
      }"
      :class="cn('group/sidebar-wrapper flex min-h-screen w-full bg-[#F8FAFC] text-[#0F172A]', props.class)"
    >
      <slot />
    </div>
  </TooltipProvider>
</template>
