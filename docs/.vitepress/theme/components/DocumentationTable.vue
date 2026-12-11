<script setup lang="ts">
import { computed, ref } from 'vue';
import { Search, X } from 'lucide-vue-next';
import {
  Table,
  TableBody,
  TableCaption,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from './ui/table';
import { InputGroup, InputGroupAddon, InputGroupButton, InputGroupInput } from './ui/input-group';

export interface TableColumn {
  readonly key: string;
  readonly label: string;
  readonly mono?: boolean;
}

const props = withDefaults(
  defineProps<{
    columns: readonly TableColumn[];
    rows: readonly Record<string, string>[];
    caption?: string;
    searchable?: boolean;
    searchPlaceholder?: string;
  }>(),
  {
    searchable: false,
    searchPlaceholder: 'Filtrer le tableau...',
  },
);

const query = ref('');

const filteredRows = computed(() => {
  const q = query.value.trim().toLowerCase();
  if (!q) return props.rows;
  return props.rows.filter((row) =>
    Object.values(row).some((value) => String(value).toLowerCase().includes(q)),
  );
});
</script>

<template>
  <div class="my-5 space-y-3">
    <div v-if="props.searchable" class="max-w-sm">
      <InputGroup>
        <InputGroupAddon align="inline-start">
          <Search class="h-4 w-4 text-[#64748B]" />
        </InputGroupAddon>
        <InputGroupInput
          v-model="query"
          :placeholder="props.searchPlaceholder"
          aria-label="Filtrer le tableau"
        />
        <InputGroupAddon v-if="query" align="inline-end">
          <InputGroupButton aria-label="Effacer le filtre" @click="query = ''">
            <X class="h-3.5 w-3.5" />
          </InputGroupButton>
        </InputGroupAddon>
      </InputGroup>
    </div>

    <div class="overflow-hidden rounded-none border border-[#E2E8F0] bg-white shadow-xs">
      <Table>
        <TableHeader>
          <TableRow class="hover:bg-[#F8FAFC]">
            <TableHead v-for="column in props.columns" :key="column.key">
              {{ column.label }}
            </TableHead>
          </TableRow>
        </TableHeader>

        <TableBody>
          <TableRow v-if="filteredRows.length === 0">
            <TableCell :colspan="props.columns.length" class="py-6 text-center text-[#64748B]">
              Aucun résultat correspondant.
            </TableCell>
          </TableRow>
          <TableRow v-for="(row, rowIndex) in filteredRows" :key="rowIndex">
            <TableCell
              v-for="column in props.columns"
              :key="column.key"
              :class="
                column.mono
                  ? 'font-mono text-[13px] font-medium text-[#2563EB] whitespace-nowrap'
                  : 'text-[#334155]'
              "
            >
              {{ row[column.key] ?? '' }}
            </TableCell>
          </TableRow>
        </TableBody>

        <TableCaption v-if="props.caption" class="px-4 pb-3">
          {{ props.caption }}
        </TableCaption>
      </Table>
    </div>
  </div>
</template>
