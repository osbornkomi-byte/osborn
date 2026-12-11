<script setup lang="ts">
import type { HTMLAttributes } from 'vue';
import { cn } from '../../../lib/utils';

const props = defineProps<{
  modelValue?: string;
  placeholder?: string;
  readonly?: boolean;
  ariaLabel?: string;
  class?: HTMLAttributes['class'];
}>();

const emit = defineEmits<{
  'update:modelValue': [value: string];
}>();
</script>

<template>
  <input
    data-slot="input-group-control"
    :value="props.modelValue"
    :placeholder="props.placeholder"
    :readonly="props.readonly"
    :aria-label="props.ariaLabel"
    :class="
      cn(
        'h-9 w-full min-w-0 flex-1 bg-transparent px-2.5 text-sm text-[#0F172A] placeholder:text-[#94A3B8] focus:outline-none',
        props.class,
      )
    "
    @input="emit('update:modelValue', ($event.target as HTMLInputElement).value)"
  />
</template>
