<script setup lang="ts">
import { computed, type HTMLAttributes } from 'vue';
import { TooltipContent, TooltipPortal, TooltipRoot, TooltipTrigger } from 'reka-ui';
import { cn } from '../../../lib/utils';
import { useSidebar } from './utils';

const props = withDefaults(
  defineProps<{
    as?: 'a' | 'button';
    href?: string;
    isActive?: boolean;
    tooltip?: string;
    class?: HTMLAttributes['class'];
  }>(),
  {
    as: 'a',
    isActive: false,
  },
);

const emit = defineEmits<{
  click: [event: MouseEvent];
}>();

const { state, isMobile } = useSidebar();
const showTooltip = computed(() => Boolean(props.tooltip) && !isMobile.value && state.value === 'collapsed');

const buttonClasses = computed(() =>
  cn(
    'flex w-full items-center gap-2.5 rounded-none px-2.5 py-2 text-left text-[13.5px] font-medium transition-colors duration-150 outline-none focus-visible:ring-2 focus-visible:ring-[#2563EB]/40 no-underline',
    !isMobile.value && state.value === 'collapsed' && 'justify-center px-0',
    props.isActive
      ? 'bg-[#EFF6FF] text-[#2563EB] font-semibold'
      : 'text-slate-600 hover:bg-slate-100/80 hover:text-slate-900',
    props.class,
  ),
);
</script>

<template>
  <TooltipRoot v-if="showTooltip">
    <TooltipTrigger as-child>
      <component
        :is="props.as"
        :href="props.as === 'a' ? props.href : undefined"
        :type="props.as === 'button' ? 'button' : undefined"
        data-slot="sidebar-menu-button"
        :data-active="props.isActive"
        :aria-current="props.isActive ? 'page' : undefined"
        :class="buttonClasses"
        @click="emit('click', $event)"
      >
        <slot />
      </component>
    </TooltipTrigger>
    <TooltipPortal>
      <TooltipContent
        side="right"
        :side-offset="10"
        class="z-50 rounded-none border border-[#E2E8F0] bg-[#FFFFFF] px-2.5 py-1.5 text-xs font-medium text-[#0F172A] shadow-sm"
      >
        {{ props.tooltip }}
      </TooltipContent>
    </TooltipPortal>
  </TooltipRoot>

  <component
    v-else
    :is="props.as"
    :href="props.as === 'a' ? props.href : undefined"
    :type="props.as === 'button' ? 'button' : undefined"
    data-slot="sidebar-menu-button"
    :data-active="props.isActive"
    :aria-current="props.isActive ? 'page' : undefined"
    :class="buttonClasses"
    @click="emit('click', $event)"
  >
    <slot />
  </component>
</template>
