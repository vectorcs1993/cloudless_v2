<template>
  <q-dialog :model-value="modelValue" :dark="dark" maximized @update:model-value="(v) => $emit('update:modelValue', v)">
    <q-card class="wire-table-card column" :class="{ 'theme-dark': dark }" :dark="dark">
      <q-card-section class="row items-center q-gutter-sm table-head col-auto">
        <div class="text-h6">Таблица проводов</div>
        <q-space />
        <q-chip dense square color="primary" text-color="white">Всего: {{ stats.total }}</q-chip>
        <q-chip dense square color="secondary" text-color="white">Цепей: {{ stats.nets }}</q-chip>
        <q-chip dense square color="warning" text-color="white">Без номера: {{ stats.noNumber }}</q-chip>
        <q-chip dense square color="negative" text-color="white">Дубликатов: {{ stats.duplicates }}</q-chip>
        <q-btn dense flat icon="close" @click="$emit('update:modelValue', false)" />
      </q-card-section>

      <q-separator />

      <q-card-section class="wire-toolbar col-auto">
        <q-input :dark="dark" dense outlined v-model="search" label="Поиск по номеру / устройству" class="search-input"
          clearable @update:model-value="(v) => updateTable({ search: v || '' })">
          <template v-slot:prepend><q-icon name="search" /></template>
        </q-input>
        <q-select :dark="dark" dense outlined v-model="status" :options="statusOptions"
          option-label="label" option-value="value" emit-value map-options label="Статус"
          class="filter-select" @update:model-value="(v) => updateTable({ filters: { ...(tableState?.filters || {}), status: v } })" />
        <q-select :dark="dark" dense outlined v-model="groupBy" :options="groupOptions"
          option-label="label" option-value="value" emit-value map-options label="Группировка"
          class="filter-select" @update:model-value="(v) => updateTable({ groupBy: v })" />
        <q-select :dark="dark" dense outlined v-model="profileId" :options="profileOptions"
          option-label="label" option-value="value" emit-value map-options label="Профиль"
          class="filter-select" />
        <q-btn dense outline color="primary" icon="format_list_numbered" label="Нумеровать"
          :disable="!selected.length" @click="$emit('renumber', { ids: selected, profileId })" />
        <q-btn dense outline color="primary" icon="tune" label="Применить профиль"
          :disable="!selected.length || !profileId" @click="$emit('apply-profile', { ids: selected, profileId })" />
        <q-btn dense outline color="secondary" icon="backspace" label="Очистить"
          :disable="!selected.length" @click="$emit('clear', selected)" />
        <q-btn dense outline color="warning" icon="merge" label="В общий узел"
          :disable="!selected.length" @click="$emit('merge', selected)" />
        <q-btn dense outline color="warning" icon="call_split" label="Разъединить"
          :disable="!selected.length" @click="$emit('split', selected)" />
        <q-btn dense outline icon="file_download" label="CSV" @click="$emit('export-csv')" />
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
      </q-card-section>

      <q-separator />

      <q-card-section class="table-body col">
        <div v-if="!flatRows.length" class="empty">Проводов не найдено</div>
        <q-table :dark="dark" :rows="flatRows" :columns="qColumns" row-key="id" dense flat
          :pagination="{ rowsPerPage: 0 }" :rows-per-page-options="[0]" hide-pagination
          selection="multiple" :selected="selectedRows"
          @update:selected="onTableSelection"
          class="wire-table">
          <template v-slot:header-cell="headerProps">
            <q-th :props="headerProps" class="col-head" @click="sortBy(headerProps.col.name)">
              {{ headerProps.col.label }}
              <q-icon v-if="sortKey === headerProps.col.name"
                :name="sortDesc ? 'arrow_downward' : 'arrow_upward'" size="12px" />
            </q-th>
          </template>

          <template v-slot:body-cell-number="cellProps">
            <q-td :props="cellProps">
              <q-input :dark="dark" dense borderless class="cell-input" :model-value="cellProps.row.number"
                placeholder="—"
                @change="(v) => $emit('update-number', { wireId: cellProps.row.wireId, number: v })" />
            </q-td>
          </template>
          <template v-slot:body-cell-prefix="cellProps">
            <q-td :props="cellProps">
              <q-input :dark="dark" dense borderless class="cell-input" :model-value="cellProps.row.prefix"
                placeholder="—"
                @change="(v) => $emit('update-field', { wireId: cellProps.row.wireId, field: 'numberPrefix', value: v })" />
            </q-td>
          </template>
          <template v-slot:body-cell-color="cellProps">
            <q-td :props="cellProps">
              <span class="color-dot" :style="{ background: cellProps.row.color || '#0f172a' }"></span>
            </q-td>
          </template>
          <template v-slot:body-cell-locked="cellProps">
            <q-td :props="cellProps" class="text-center">
              <q-btn dense flat size="sm" :icon="cellProps.row.locked ? 'lock' : 'lock_open'"
                :color="cellProps.row.locked ? 'warning' : undefined"
                @click="$emit('toggle-lock', cellProps.row.wireId)" />
            </q-td>
          </template>
          <template v-slot:body-cell-status="cellProps">
            <q-td :props="cellProps">
              <span class="status" :class="'status-' + cellProps.row.status">
                {{ statusLabel(cellProps.row.status) }}
              </span>
            </q-td>
          </template>
          <template v-slot:body-cell-note="cellProps">
            <q-td :props="cellProps">
              <q-input :dark="dark" dense borderless class="cell-input" :model-value="cellProps.row.note"
                @change="(v) => $emit('update-field', { wireId: cellProps.row.wireId, field: 'note', value: v })" />
            </q-td>
          </template>
          <template v-slot:body-cell-section="cellProps">
            <q-td :props="cellProps">
              <q-input :dark="dark" dense borderless class="cell-input" :model-value="cellProps.row.section"
                @change="(v) => $emit('update-field', { wireId: cellProps.row.wireId, field: 'section', value: v })" />
            </q-td>
          </template>
          <template v-slot:body-cell-phase="cellProps">
            <q-td :props="cellProps">
              <q-input :dark="dark" dense borderless class="cell-input" :model-value="cellProps.row.phase"
                @change="(v) => $emit('update-field', { wireId: cellProps.row.wireId, field: 'phase', value: v })" />
            </q-td>
          </template>
          <template v-slot:body-cell-commonNode="cellProps">
            <q-td :props="cellProps">{{ cellProps.row.commonNodeName || '—' }}</q-td>
          </template>
          <template v-slot:body-cell-actions="cellProps">
            <q-td :props="cellProps" class="actions-col">
              <q-btn dense flat size="sm" icon="my_location" title="Перейти к проводу"
                @click="$emit('focus-wire', cellProps.row.wireId)" />
              <q-btn dense flat size="sm" icon="select_all" title="Выделить на холсте"
                @click="$emit('select-wires', [cellProps.row.wireId])" />
            </q-td>
          </template>
        </q-table>
      </q-card-section>

      <q-separator />

      <q-card-actions align="right" class="table-foot col-auto">
        <span class="selection-info">Выбрано строк: {{ selected.length }}</span>
        <q-space />
        <q-btn flat label="Закрыть" @click="$emit('update:modelValue', false)" />
      </q-card-actions>
    </q-card>
  </q-dialog>
</template>

<script setup>
import { computed, ref, watch } from 'vue';
import { STATUS_LABELS } from '../pages/WireTable.js';

const props = defineProps({
  modelValue: { type: Boolean, default: false },
  dark: { type: Boolean, default: false },
  groups: { type: Array, default: () => [] },
  columns: { type: Array, default: () => [] },
  stats: { type: Object, default: () => ({ total: 0, nets: 0, noNumber: 0, duplicates: 0, locked: 0 }) },
  tableState: { type: Object, default: null },
  commonNodes: { type: Array, default: () => [] },
  profiles: { type: Array, default: () => [] },
  selectedIds: { type: Array, default: () => [] },
});

const emit = defineEmits([
  'update:modelValue', 'update:selected-ids', 'update:table-state',
  'update-number', 'update-field', 'toggle-lock', 'clear', 'renumber',
  'apply-profile', 'merge', 'split', 'focus-wire', 'select-wires', 'export-csv',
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
const profileId = ref(null);

watch(() => props.tableState, (state) => {
  if (!state) return;
  search.value = state.search || '';
  status.value = state.filters?.status || 'all';
  groupBy.value = state.groupBy || 'net';
  hiddenColumns.value = Array.isArray(state.hiddenColumns) ? [...state.hiddenColumns] : [];
  if (!profileId.value && props.profiles.length) {
    profileId.value = props.profiles.find((p) => p.enabled !== false)?.id || props.profiles[0].id;
  }
}, { immediate: true, deep: true });

watch(() => props.profiles, (list) => {
  if (!profileId.value && list && list.length) profileId.value = list[0].id;
}, { immediate: true });

const sortKey = computed(() => props.tableState?.sort?.key || 'number');
const sortDesc = computed(() => props.tableState?.sort?.descending === true);

const profileOptions = computed(() => (props.profiles || []).map((p) => ({ label: p.name, value: p.id })));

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
    headerStyle: 'width: 96px',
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
.wire-table-card {
  width: 100%;
  height: 100%;
  max-height: 100vh;
  display: flex !important;
  flex-direction: column !important;
  overflow: hidden;
  background: #ffffff;
  color: #0f172a;
}

.wire-table-card.theme-dark {
  background: #252526;
  color: #e5e7eb;
}

.wire-table-card.theme-dark .table-body {
  background: #1e1e1e;
}

.wire-table-card.theme-dark :deep(.q-table__container),
.wire-table-card.theme-dark :deep(.q-table__card) {
  background: transparent;
  color: #e5e7eb;
}

.wire-table-card.theme-dark :deep(.q-table thead tr),
.wire-table-card.theme-dark :deep(.q-table tbody td) {
  color: #e5e7eb;
}

.wire-table-card.theme-dark :deep(thead th) {
  color: #cbd5e1;
  border-color: rgba(148, 163, 184, 0.25);
}

.wire-table-card.theme-dark :deep(tbody td) {
  color: #e5e7eb;
  border-color: rgba(148, 163, 184, 0.15);
}

.wire-table-card.theme-dark :deep(.q-expansion-item__container) {
  background: #252526;
}

.wire-table-card.theme-dark .row-selected {
  background: rgba(96, 165, 250, 0.18);
}

.wire-table-card.theme-dark .selection-info,
.wire-table-card.theme-dark .empty {
  color: #94a3b8;
}

.wire-table-card.theme-dark .status-empty {
  background: rgba(148, 163, 184, 0.25);
  color: #cbd5e1;
}

.table-head {
  flex-shrink: 0;
}

.wire-toolbar {
  display: flex !important;
  flex-direction: row !important;
  flex-wrap: nowrap !important;
  align-items: center;
  gap: 6px;
  height: auto !important;
  flex: 0 0 auto !important;
  padding: 8px !important;
  overflow-x: auto;
  overflow-y: hidden;
  white-space: nowrap;
}

.wire-toolbar > * {
  flex: 0 0 auto;
}

.search-input {
  width: 240px;
}

.filter-select {
  width: 160px;
}

.table-body {
  flex: 1 1 auto !important;
  min-height: 160px;
  overflow: auto;
}

.wire-table {
  font-size: 12px;
  width: 100%;
}

.col-head {
  cursor: pointer;
  white-space: nowrap;
  user-select: none;
}

.sel-col {
  width: 44px;
  text-align: center;
}

.actions-col {
  width: 90px;
  white-space: nowrap;
}

.row-selected {
  background: rgba(33, 150, 243, 0.12);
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

.empty {
  padding: 32px;
  text-align: center;
  color: #94a3b8;
}

.selection-info {
  font-size: 12px;
  color: #64748b;
  margin-left: 12px;
}
</style>
