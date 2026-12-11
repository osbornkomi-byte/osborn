<script setup lang="ts">
import { onMounted, ref, watch, type Component } from 'vue';
import { useData, useRoute, withBase } from 'vitepress';
import {
  BookOpen,
  CheckCircle2,
  ChevronDown,
  Download,
  FileSearch,
  GitBranch,
  GitFork,
  GitPullRequest,
  HelpCircle,
  House,
  KeyRound,
  Layers,
  RefreshCw,
  Rocket,
  SearchCode,
  ShieldCheck,
  Terminal,
  UploadCloud,
  UserCheck,
  Zap,
} from 'lucide-vue-next';
import {
  Sidebar,
  SidebarContent,
  SidebarGroup,
  SidebarGroupContent,
  SidebarGroupLabel,
  SidebarHeader,
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
  SidebarRail,
  useSidebar,
} from './ui/sidebar';
import sidebarLogo from '../../../a.png';
import { SIDEBAR_NAVIGATION, normalizeDocPath, type NavGroup } from '../navigation';

const GROUPS_STORAGE_KEY = 'osborn-sidebar-groups';

const route = useRoute();
const { site } = useData();
const { state, isMobile, setOpenMobile } = useSidebar();

const iconMap: Record<string, Component> = {
  House,
  BookOpen,
  CheckCircle2,
  Download,
  Zap,
  KeyRound,
  SearchCode,
  Rocket,
  RefreshCw,
  GitBranch,
  Terminal,
  FileSearch,
  UserCheck,
  UploadCloud,
  GitFork,
  ShieldCheck,
  Layers,
  GitPullRequest,
  HelpCircle,
};

const openGroups = ref<Record<string, boolean>>(
  Object.fromEntries(SIDEBAR_NAVIGATION.map((group) => [group.label, true])),
);

function isCollapsibleGroup(group: NavGroup): boolean {
  return group.items.length > 1;
}

function isItemActive(href: string): boolean {
  const current = normalizeDocPath(route.path, site.value.base);
  const target = normalizeDocPath(href, site.value.base);
  return current === target;
}

function isGroupOpen(group: NavGroup): boolean {
  if (!isCollapsibleGroup(group)) return true;
  if (!isMobile.value && state.value === 'collapsed') return true;
  return openGroups.value[group.label] !== false;
}

function persistOpenGroups() {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(GROUPS_STORAGE_KEY, JSON.stringify(openGroups.value));
  } catch {
    // Ignore storage access errors.
  }
}

function toggleGroup(label: string) {
  openGroups.value = {
    ...openGroups.value,
    [label]: !(openGroups.value[label] !== false),
  };
  persistOpenGroups();
}

function ensureActiveGroupOpen() {
  for (const group of SIDEBAR_NAVIGATION) {
    if (isCollapsibleGroup(group) && group.items.some((item) => isItemActive(item.href))) {
      if (openGroups.value[group.label] === false) {
        openGroups.value = {
          ...openGroups.value,
          [group.label]: true,
        };
      }
    }
  }
}

function handleNavigate() {
  if (isMobile.value) {
    setOpenMobile(false);
  }
}

onMounted(() => {
  if (typeof window !== 'undefined') {
    try {
      const saved = window.localStorage.getItem(GROUPS_STORAGE_KEY);
      if (saved) {
        const parsed = JSON.parse(saved) as Record<string, boolean>;
        openGroups.value = {
          ...openGroups.value,
          ...parsed,
        };
      }
    } catch {
      // Ignore invalid persisted state.
    }
  }
  ensureActiveGroupOpen();
});

watch(
  () => route.path,
  () => {
    ensureActiveGroupOpen();
  },
);
</script>

<template>
  <Sidebar collapsible="icon">
    <SidebarHeader class="h-15 justify-center overflow-hidden p-0 px-3">
      <a
        :href="withBase('/')"
        aria-label="Accueil de la documentation OSBORN"
        class="flex h-full w-full items-center justify-center overflow-hidden rounded-none no-underline transition hover:opacity-85"
        @click="handleNavigate"
      >
        <span
          class="relative block shrink-0 overflow-hidden transition-[width] duration-200 ease-in-out"
          :style="{
            height: '34px',
            width: isMobile || state === 'expanded' ? '168px' : '34px',
          }"
        >
          <img
            :src="sidebarLogo"
            alt="OSBORN"
            class="absolute block"
            style="width: 245.15px; max-width: none; height: auto; left: -39.4px; top: -136.27px"
          />
        </span>
      </a>
    </SidebarHeader>

    <SidebarContent>
      <SidebarGroup v-for="group in SIDEBAR_NAVIGATION" :key="group.label">
        <SidebarGroupLabel v-if="!isCollapsibleGroup(group)">
          {{ group.label }}
        </SidebarGroupLabel>

        <button
          v-else
          v-show="isMobile || state === 'expanded'"
          type="button"
          :aria-expanded="isGroupOpen(group)"
          class="flex h-8 w-full cursor-pointer items-center justify-between rounded-none px-2.5 text-left text-[11px] font-semibold tracking-wider text-slate-500 uppercase transition-colors hover:bg-slate-100/80 hover:text-slate-900 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#2563EB]/40"
          @click="toggleGroup(group.label)"
        >
          <span class="truncate">{{ group.label }}</span>
          <ChevronDown
            class="h-3.5 w-3.5 shrink-0 text-slate-400 transition-transform duration-200"
            :class="isGroupOpen(group) ? 'rotate-0' : '-rotate-90'"
          />
        </button>

        <SidebarGroupContent v-show="isGroupOpen(group)">
          <SidebarMenu>
            <SidebarMenuItem v-for="item in group.items" :key="item.href">
              <SidebarMenuButton
                :href="withBase(item.href)"
                :is-active="isItemActive(item.href)"
                :tooltip="item.title"
                @click="handleNavigate"
              >
                <component
                  :is="iconMap[item.icon] ?? BookOpen"
                  class="h-4 w-4 shrink-0"
                  :class="isItemActive(item.href) ? 'text-[#2563EB]' : 'text-[#64748B]'"
                />
                <span v-show="isMobile || state === 'expanded'" class="truncate">
                  {{ item.title }}
                </span>
              </SidebarMenuButton>
            </SidebarMenuItem>
          </SidebarMenu>
        </SidebarGroupContent>
      </SidebarGroup>
    </SidebarContent>

    <SidebarRail />
  </Sidebar>
</template>
