<template>
  <div class="wire-table-panel" :class="{ 'theme-dark': dark }">
    <q-table :dark="dark" :rows="flatRows" :columns="qColumns" row-key="id" dense flat
      virtual-scroll :virtual-scroll-item-size="32" :virtual-scroll-sticky-size-start="32"
      :pagination="{ rowsPerPage: 0 }" :rows-per-page-options="[0]" hide-pagination
      selection="multiple" :selected="selectedRows" @update:selected="onTableSelection" class="wire-table">

      <template v-slot:header-default="props">
        <q-tr :props="props">
          <q-th v-for="col in props.cols" :key="col.name" :props="props" :class="{ 'col-head': col.sortable !== false }" @click.stop="col.sortable !== false && sortBy(col.name)">
            {{ col.label }}
            <q-icon v-if="col.sortable !== false && sortKey === col.name" :name="sortDesc ? 'arrow_downward' : 'arrow_upward'" size="12px" />
          </q-th>
        </q-tr>
      </template>

      <template v-slot:body-row-default="rowProps">
        <q-tr :props="rowProps" :class="{ 'selected-row': selected.includes(rowProps.row.id) }">
          <q-td v-for="col in rowProps.cols" :key="col.name" :props="rowProps">
            <template v-if="col.name === 'fullNumber'">
              <span :class="{ 'text-muted': !rowProps.row.fullNumber }">{{ rowProps.row.fullNumber || '—' }}</span>
            </template>
            <template v-else-if="col.name === 'number'">
              <q-input :dark="dark" dense borderless class="cell-input" :model-value="rowProps.row.number" placeholder="—"
                @change="(v) => $emit('update-number', { wireId: rowProps.row.wireId, number: v })" />
            </template>
            <template v-else-if="col.name === 'prefix'">
              <q-input :dark="dark" dense borderless class="cell-input" :model-value="rowProps.row.prefix" placeholder="—"
                @change="(v) => $emit('update-field', { wireId: rowProps.row.wireId, field: 'numberPrefix', value: v })" />
            </template>
            <template v-else-if="col.name === 'color'">
              <span class="color-dot" :style="{ background: rowProps.row.color || '#0f172a' }"></span>
            </template>
            <template v-else-if="col.name === 'locked'">
              <q-btn dense flat size="sm" :icon="rowProps.row.locked ? 'lock' : 'lock_open'"
                :color="rowProps.row.locked ? 'warning' : undefined" @click.stop="$emit('toggle-lock', rowProps.row.wireId)" />
            </template>
            <template v-else-if="col.name === 'status'">
              <span class="status" :class="'status-' + rowProps.row.status">{{ statusLabel(rowProps.row.status) }}</span>
            </template>
            <template v-else-if="col.name === 'note'">
              <q-input :dark="dark" dense borderless class="cell-input" :model-value="rowProps.row.note"
                @change="(v) => $emit('update-field', { wireId: rowProps.row.wireId, field: 'note', value: v })" />
            </template>
            <template v-else-if="col.name === 'section'">
              <q-input :dark="dark" dense borderless class="cell-input" :model-value="rowProps.row.section"
                @change="(v) => $emit('update-field', { wireId: rowProps.row.wireId, field: 'section', value: v })" />
            </template>
            <template v-else-if="col.name === 'phase'">
              <q-input :dark="dark" dense borderless class="cell-input" :model-value="rowProps.row.phase"
                @change="(v) => $emit('update-field', { wireId: rowProps.row.wireId, field: 'phase', value: v })" />
            </template>
            <template v-else-if="col.name === 'commonNode'">
              {{ rowProps.row.commonNodeName || '—' }}
            </template>
            <template v-else-if="col.name === 'actions'">
              <q-btn dense flat size="sm" icon="my_location" title="Перейти к проводу"
                @click.stop="$emit('focus-wire', rowProps.row.wireId)" />
              <q-btn dense flat size="sm" icon="select_all" title="Выделить на холсте"
                @click.stop="$emit('select-wires', [rowProps.row.wireId])" />
            </template>
            <template v-else>
              {{ col.field(rowProps.row) }}
            </template>
          </q-td>
        </q-tr>
      </template>

      <template v-slot:top>
        <div class="table-toolbar">
          <div class="toolbar-row">
            <PanelInput :dark="dark" v-model="search" label="Поиск по номеру / устройству" class="search-input" clearable
              @update:model-value="(v) => updateTable({ search: v || '' })">
              <template v-slot:prepend><q-icon name="search" /></template>
            </PanelInput>
            <PanelSelect :dark="dark" v-model="status" :options="statusOptions" option-label="label" option-value="value"
              emit-value map-options label="Статус" class="filter-select"
              @update:model-value="(v) => updateTable({ filters: { ...(tableState?.filters || {}), status: v } })" />
            <PanelSelect :dark="dark" v-model="groupBy" :options="groupOptions" option-label="label" option-value="value"
              emit-value map-options label="Группировка" class="filter-select"
              @update:model-value="(v) => updateTable({ groupBy: v })" />
          </div>
          <div class="toolbar-actions">
            <PanelButton icon="format_list_numbered" label="Нумеровать" :disable="!selected.length" @click="$emit('renumber', selected)" />
            <PanelButton icon="backspace" label="Очистить" color="secondary" :disable="!selected.length" @click="$emit('clear', selected)" />
            <PanelButton icon="merge" label="Узел" color="warning" :disable="!selected.length" @click="$emit('merge', selected)" />
            <PanelButton icon="call_split" label="Разъединить" color="warning" :disable="!selected.length" @click="$emit('split', selected)" />
            <PanelButton icon="file_download" label="CSV" @click="$emit('export-csv')" />
            <q-btn dense flat icon="view_column" title="Колонки">
              <q-menu>
                <q-list dense style="min-width: 180px">
                  <q-item v-for="col in columns" :key="col.key" clickable @click="toggleColumn(col.key)">
                    <q-item-section avatar>
                      <q-checkbox :dark="dark" :model-value="!hiddenColumns.includes(col.key)" @click.stop="toggleColumn(col.key)" />
                    </q-item-section>
                    <q-item-section>{{ col.label }}</q-item-section>
                  </q-item>
                </q-list>
              </q-menu>
            </q-btn>
          </div>
        </div>
      </template>

      <template v-slot:top-right>
        <div class="table-foot row items-center">
          <span class="selection-info">Всего: {{ stats.total }} · Цепей: {{ stats.nets }} · Без номера: {{ stats.noNumber }}</span>
          <q-space />
          <span class="selection-info">Выбрано: {{ selected.length }}</span>
        </div>
      </template>
    </q-table>
  </div>
</template>

<script setup>
import { computed, ref, watch } from 'vue';
import { STATUS_LABELS } from '../pages/WireTable.js';
import PanelButton from './PanelButton.vue';
import PanelInput from './PanelInput.vue';
import PanelSelect from './PanelSelect.vue';

const props = defineProps({
  dark: { type: Boolean, default: false },
  groups: { type: Array, default: () => [] },
  columns: { type: Array, default: () => [] },
  stats: { type: Object, default: () => ({ total: 0, nets: 0, noNumber: 0, duplicates: 0, locked: 0 }) },
  tableState: { type: Object, default: null },
  commonNodes: { type: Array, default: () => [] },
  selectedIds: { type: Array, default: () => [] },
});

const emit = defineEmits([
  'update:selected-ids', 'update:table-state',
  'update-number', 'update-field', 'toggle-lock', 'clear', 'renumber',
  'merge', 'split', 'focus-wire', 'select-wires', 'export-csv',
]);

const statusOptions = [
  { label: 'Все', value: 'all' },
  { label: 'ОК', value: 'ok' },
  { label: 'Пусто', value: 'empty' },
  { label: 'Дубликат', value: 'duplicate' },
  { label: 'Конфликт', value: 'conflict' },
];

const groupOptions = [
  { label: 'По цепям', value: 'net' },
  { label: 'По общим узлам', value: 'commonNode' },
  { label: 'Без группировки', value: 'none' },
];

const search = ref('');
const status = ref('all');
const groupBy = ref('net');
const hiddenColumns = ref([]);

watch(() => props.tableState, (state) => {
  if (!state) return;
  search.value = state.search || '';
  status.value = state.filters?.status || 'all';
  groupBy.value = state.groupBy || 'net';
  hiddenColumns.value = Array.isArray(state.hiddenColumns) ? [...state.hiddenColumns] : [];
}, { immediate: true, deep: true });

const sortKey = computed(() => props.tableState?.sort?.key || 'number');
const sortDesc = computed(() => props.tableState?.sort?.descending === true);

const FIELD_ALIASES = { layer: 'layerName', commonNode: 'commonNodeName' };

const qColumns = computed(() => {
  const cols = (props.columns || [])
    .filter((col) => !hiddenColumns.value.includes(col.key))
    .map((col) => ({
      name: col.key,
      label: col.label,
      field: (row) => row[FIELD_ALIASES[col.key] || col.key],
      align: 'left',
      sortable: false,
      headerStyle: `min-width:${col.width || 80}px`,
    }));
  cols.push({
    name: 'actions',
    label: 'Действия',
    field: () => '',
    align: 'center',
    sortable: false,
    headerStyle: 'width: 88px',
  });
  return cols;
});

const selected = computed({
  get: () => props.selectedIds || [],
  set: (value) => emit('update:selected-ids', value),
});

function isSelected(id) {
  return selected.value.includes(id);
}

const flatRows = computed(() => (props.groups || []).flatMap((group) => group.rows || []));

const selectedRows = computed(() => flatRows.value.filter((row) => isSelected(row.id)));

function onTableSelection(rows) {
  selected.value = (rows || []).map((row) => row.id);
}

function statusLabel(value) {
  return STATUS_LABELS[value] || value;
}

function updateTable(patch) {
  emit('update:table-state', patch);
}

function toggleColumn(key) {
  const set = new Set(hiddenColumns.value);
  if (set.has(key)) set.delete(key);
  else set.add(key);
  hiddenColumns.value = Array.from(set);
  updateTable({ hiddenColumns: hiddenColumns.value });
}

function sortBy(key) {
  if (!key) return;
  const descending = sortKey.value === key ? !sortDesc.value : false;
  updateTable({ sort: { key, descending } });
}
</script>

<style scoped>
.wire-table-panel {
  width: 100%;
  height: 100%;
  min-height: 0;
  display: flex;
  flex-direction: column;
  overflow: hidden;
  background: #ffffff;
  color: #0f172a;
}

.wire-table-panel.theme-dark {
  background: #252526;
  color: #e5e7eb;
}

.wire-table-panel.theme-dark :deep(.q-table__container),
.wire-table-panel.theme-dark :deep(.q-table__card) {
  background: transparent;
  color: #e5e7eb;
}

.wire-table-panel.theme-dark :deep(.q-table thead tr),
.wire-table-panel.theme-dark :deep(.q-table tbody td) {
  color: #e5e7eb;
}

.wire-table-panel.theme-dark :deep(thead th) {
  color: #cbd5e1;
  border-color: rgba(148, 163, 184, 0.25);
}

.wire-table-panel.theme-dark :deep(tbody td) {
  color: #e5e7eb;
  border-color: rgba(148, 163, 184, 0.15);
}

.wire-table-panel.theme-dark .selection-info {
  color: #94a3b8;
}

.wire-table-panel.theme-dark .status-empty {
  background: rgba(148, 163, 184, 0.25);
  color: #cbd5e1;
}

.wire-table {
  flex: 1;
  min-height: 0;
  font-size: 12px;
  width: 100%;
}

/* Toolbar внутри q-table top slot */
.table-toolbar {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 6px;
  padding: 6px 8px;
}

.toolbar-row,
.toolbar-actions {
  display: flex;
  align-items: center;
  gap: 6px;
  flex-wrap: wrap;
  min-width: 0;
}

.toolbar-actions {
  margin-left: auto;
}

.search-input {
  width: clamp(140px, 24vw, 260px);
}

.filter-select {
  width: clamp(110px, 16vw, 160px);
}

.table-foot {
  flex-shrink: 0;
  padding: 4px 10px;
}

.col-head {
  cursor: pointer;
  white-space: nowrap;
  user-select: none;
}

.actions-col {
  white-space: nowrap;
}

.cell-input {
  min-width: 60px;
}

.color-dot {
  display: inline-block;
  width: 14px;
  height: 14px;
  border-radius: 3px;
  border: 1px solid rgba(148, 163, 184, 0.6);
}

.status {
  font-size: 11px;
  font-weight: 600;
  padding: 1px 6px;
  border-radius: 8px;
  background: rgba(34, 197, 94, 0.15);
  color: #15803d;
}

.status-empty {
  background: rgba(148, 163, 184, 0.2);
  color: #475569;
}

.status-duplicate,
.status-conflict {
  background: rgba(239, 68, 68, 0.15);
  color: #b91c1c;
}

.text-muted {
  color: #94a3b8;
}

.selection-info {
  font-size: 12px;
  color: #64748b;
}
</style>
