<template>
  <q-dialog :model-value="modelValue" class="theme-dark" maximized @update:model-value="(v) => $emit('update:modelValue', v)">
    <q-card class="device-table-card column">
      <!-- Заголовок -->
      <q-card-section class="row items-center q-gutter-sm table-head col-auto">
        <div class="text-h6">Таблица аппаратов</div>
        <q-chip dense square color="primary" text-color="white">Всего: {{ devices.length }}</q-chip>
        <q-space />
        <q-btn dense flat icon="close" @click="$emit('update:modelValue', false)" />
      </q-card-section>

      <q-separator />

      <!-- Панель инструментов -->
      <q-card-section class="device-toolbar col-auto">
        <PanelInput v-model="search" label="Поиск по БЦО / названию" class="search-input"
          clearable>
          <template #prepend><q-icon name="search" /></template>
        </PanelInput>

        <q-select v-model="activeFilter" :options="categoryOptions"
          option-label="label" option-value="value" emit-value map-options label="Категория"
          class="filter-select" />

        <PanelButton icon="add" label="Добавить"
          @click="$emit('create-device')" />

        <PanelButton icon="delete" label="Удалить выбранные" color="secondary"
          :disable="!selected.length" @click="$emit('delete-selected', selected)" />

        <PanelButton icon="content_copy" label="Выделить части" color="info"
          :disable="!selected.length" @click="$emit('select-parts', selected)" />

        <PanelButton icon="file_download" label="CSV" @click="exportCSV" />

        <q-btn dense flat icon="view_column" title="Колонки">
          <q-menu>
            <q-list dense style="min-width: 180px">
              <q-item v-for="col in columns" :key="col.key" clickable @click="toggleColumn(col.key)">
                <q-item-section avatar>
                  <q-checkbox :model-value="!hiddenColumns.includes(col.key)" @click.stop="toggleColumn(col.key)" />
                </q-item-section>
                <q-item-section>{{ col.label }}</q-item-section>
              </q-item>
            </q-list>
          </q-menu>
        </q-btn>
      </q-card-section>

      <q-separator />

      <!-- Таблица -->
      <q-card-section class="table-body col">
        <div v-if="!filtered.length" class="empty">Аппаратов не найдено</div>
        <q-table :rows="filtered" :columns="visibleColumns" row-key="deviceId" dense flat
          :pagination="{ rowsPerPage: 0 }" :rows-per-page-options="[0]" hide-pagination
          selection="multiple" :selected="selectedRows"
          @update:selected="onTableSelection"
          class="device-table">
          <template v-slot:header-cell="headerProps">
            <q-th :props="headerProps" class="col-head" @click="sortBy(headerProps.col.name)">
              {{ headerProps.col.label }}
              <q-icon v-if="sortKey === headerProps.col.name"
                :name="sortDesc ? 'arrow_downward' : 'arrow_upward'" size="12px" />
            </q-th>
          </template>

          <template v-slot:body-cell-bco="cellProps">
            <q-td :props="cellProps">
              <q-input dense borderless class="cell-input" :model-value="cellProps.row.bco"
                @change="(v) => $emit('rename', { deviceId: cellProps.row.deviceId, bco: v, name: cellProps.row.name })" />
            </q-td>
          </template>

          <template v-slot:body-cell-name="cellProps">
            <q-td :props="cellProps">
              <q-input dense borderless class="cell-input" :model-value="cellProps.row.name"
                @change="(v) => $emit('rename', { deviceId: cellProps.row.deviceId, bco: cellProps.row.bco, name: v })" />
            </q-td>
          </template>

          <template v-slot:body-cell-template="cellProps">
            <q-td :props="cellProps">
              <span class="template-name">{{ cellProps.row.templateName }}</span>
            </q-td>
          </template>

          <template v-slot:body-cell-category="cellProps">
            <q-td :props="cellProps">
              <q-badge :color="getCategoryColor(cellProps.row.category)" :label="cellProps.row.category" dense />
            </q-td>
          </template>

          <template v-slot:body-cell-partsCount="cellProps">
            <q-td :props="cellProps" class="text-center">
              <q-badge color="primary" :label="String(cellProps.row.partsCount)" dense />
            </q-td>
          </template>

          <template v-slot:body-cell-actions="cellProps">
            <q-td :props="cellProps" class="actions-col">
              <q-btn dense flat size="sm" icon="my_location" title="Найти на холсте"
                @click="$emit('focus-device', cellProps.row.deviceId)" />
              <q-btn dense flat size="sm" icon="select_all" title="Выделить все части"
                @click="$emit('select-parts', [cellProps.row])" />
              <q-btn dense flat size="sm" icon="edit" title="Переименовать"
                @click="$emit('rename', { deviceId: cellProps.row.deviceId, bco: cellProps.row.bco, name: cellProps.row.name })" />
              <q-btn dense flat size="sm" icon="delete" color="negative" title="Удалить"
                @click="$emit('delete-single', cellProps.row.deviceId)" />
            </q-td>
          </template>
        </q-table>
      </q-card-section>

      <q-separator />

      <!-- Подвал -->
      <q-card-actions align="right" class="table-foot col-auto">
        <span class="selection-info">Выбрано строк: {{ selected.length }}</span>
        <q-space />
        <q-btn flat label="Закрыть" @click="$emit('update:modelValue', false)" />
      </q-card-actions>
    </q-card>
  </q-dialog>
</template>

<script setup>
import { ref, computed } from 'vue';
import { getAllDeviceTemplates } from '../pages/DeviceLibrary.js';
import PanelButton from './PanelButton.vue';
import PanelInput from './PanelInput.vue';

const props = defineProps({
  modelValue: { type: Boolean, default: false },
  devices: { type: Array, default: () => [] },
  deviceInstances: { type: Function, default: () => () => [] },
});

const emit = defineEmits([
  'update:modelValue',
  'create-device',
  'delete-selected',
  'delete-single',
  'rename',
  'select-parts',
  'focus-device',
  'export-csv',
]);

const search = ref('');
const activeFilter = ref('all');
const sortKey = ref('');
const sortDesc = ref(false);
const hiddenColumns = ref([]);

const selected = ref([]);

const columns = [
  { name: 'bco', label: 'БЦО', field: 'bco', align: 'left', sortable: true, visible: true },
  { name: 'name', label: 'Название', field: 'name', align: 'left', sortable: true, visible: true },
  { name: 'template', label: 'Шаблон', field: 'templateName', align: 'left', sortable: true, visible: true },
  { name: 'category', label: 'Категория', field: 'category', align: 'center', sortable: true, visible: true },
  { name: 'partsCount', label: 'Части', field: 'partsCount', align: 'center', sortable: true, visible: true },
  { name: 'createdAt', label: 'Создан', field: 'createdAt', align: 'center', sortable: true, visible: false },
  { name: 'actions', label: 'Действия', align: 'center', sortable: false, visible: true },
];

const visibleColumns = computed(() => columns.filter((c) => !hiddenColumns.value.includes(c.name)));

const categoryOptions = computed(() => {
  const cats = ['all', ...new Set(props.devices.map((d) => {
    const tpl = getAllDeviceTemplates().find((t) => t.templateId === d.templateId);
    return tpl?.category || 'power';
  }))];
  return [
    { value: 'all', label: 'Все' },
    ...cats.filter((c) => c !== 'all').map((c) => ({ value: c, label: c === 'power' ? 'Силовые' : c === 'control' ? 'Управление' : c })),
  ];
});

const deviceMap = computed(() => {
  const templates = getAllDeviceTemplates();
  const map = {};
  for (const tpl of templates) {
    map[tpl.templateId] = tpl;
  }
  return map;
});

const tableRows = computed(() => {
  return props.devices.map((device) => {
    const tpl = deviceMap.value[device.templateId];
    const partsCount = props.deviceInstances(device.deviceId)?.length || 0;
    return {
      deviceId: device.deviceId,
      bco: device.bco || '',
      name: device.name || '',
      templateId: device.templateId || '',
      templateName: tpl?.name || 'Неизвестный шаблон',
      category: tpl?.category || 'power',
      partsCount,
      createdAt: device.createdAt || 0,
    };
  });
});

const filtered = computed(() => {
  const q = search.value.trim().toLowerCase();
  const cat = activeFilter.value;
  let rows = tableRows.value;
  if (q) {
    rows = rows.filter((r) =>
      (r.bco || '').toLowerCase().includes(q) ||
      (r.name || '').toLowerCase().includes(q) ||
      (r.templateName || '').toLowerCase().includes(q)
    );
  }
  if (cat && cat !== 'all') {
    rows = rows.filter((r) => r.category === cat);
  }
  if (sortKey.value) {
    const key = sortKey.value;
    const dir = sortDesc.value ? -1 : 1;
    rows = [...rows].sort((a, b) => {
      const va = a[key];
      const vb = b[key];
      if (typeof va === 'number' && typeof vb === 'number') return (va - vb) * dir;
      const cmp = String(va || '').localeCompare(String(vb || ''));
      return cmp * dir;
    });
  }
  return rows;
});

function sortBy(key) {
  if (sortKey.value === key) {
    sortDesc.value = !sortDesc.value;
  } else {
    sortKey.value = key;
    sortDesc.value = false;
  }
}

function toggleColumn(key) {
  const idx = hiddenColumns.value.indexOf(key);
  if (idx >= 0) hiddenColumns.value.splice(idx, 1);
  else hiddenColumns.value.push(key);
}

function getCategoryColor(cat) {
  switch (cat) {
    case 'power': return 'red';
    case 'control': return 'blue';
    default: return 'grey';
  }
}

const selectedRows = computed(() => selected.value);

function onTableSelection(rows) {
  selected.value = rows;
}

function exportCSV() {
  const rows = filtered.value;
  if (!rows.length) return;
  const header = 'БЦО,Название,Шаблон,Категория,Части\n';
  const csv = header + rows.map((r) =>
    `"${r.bco}","${r.name}","${r.templateName}","${r.category}","${r.partsCount}"`
  ).join('\n');
  const blob = new Blob(['\uFEFF' + csv], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = 'devices.csv';
  a.click();
  URL.revokeObjectURL(url);
  emit('export-csv');
}
</script>

<style scoped>
.device-table-card {
  background: #ffffff;
  color: #0f172a;
}

.theme-dark .device-table-card {
  background: #252526;
  color: #e5e7eb;
}

/* ===== Тёмная тема — таблица ===== */
.theme-dark .device-table-card :deep(.q-table__container),
.theme-dark .device-table-card :deep(.q-table__card) {
  background: transparent;
  color: #e5e7eb;
}

.theme-dark .device-table-card :deep(.q-table thead tr) {
  background: #252526;
  color: #cbd5e1;
}

.theme-dark .device-table-card :deep(.q-table thead th) {
  color: #cbd5e1;
  border-color: rgba(148, 163, 184, 0.25);
}

.theme-dark .device-table-card :deep(.q-table tbody td) {
  color: #e5e7eb;
  border-color: rgba(148, 163, 184, 0.15);
}

.theme-dark .device-table-card :deep(.q-table tbody tr) {
  background: transparent;
}

.theme-dark .device-table-card :deep(.q-table tbody tr:hover) {
  background: rgba(96, 165, 250, 0.08);
}

.theme-dark .device-table-card :deep(.row-selected) {
  background: rgba(96, 165, 250, 0.18) !important;
}

.theme-dark .device-table-card :deep(.q-checkbox__inner) {
  color: #e5e7eb;
}

.theme-dark .device-table-card :deep(.q-field__control) {
  color: #e5e7eb;
}

.theme-dark .device-table-card :deep(.q-field__native),
.theme-dark .device-table-card :deep(.q-field__input) {
  color: #e5e7eb;
}

.theme-dark .device-table-card :deep(.q-field__label) {
  color: rgba(229, 231, 235, 0.6);
}

.theme-dark .device-table-card :deep(.q-field--focused .q-field__label),
.theme-dark .device-table-card :deep(.q-field--filled .q-field__label) {
  color: #93c5fd;
}

.theme-dark .device-table-card :deep(.q-field__marginal) {
  color: #94a3b8;
}

.theme-dark .device-table-card :deep(.q-select__dialog) {
  background: #252526;
  color: #e5e7eb;
}

.theme-dark .device-table-card :deep(.q-select__dialog .q-virtual-scroll__content) {
  background: #252526;
}

.theme-dark .device-table-card :deep(.q-select__dialog .q-item) {
  color: #e5e7eb;
}

.theme-dark .device-table-card :deep(.q-select__dialog .q-item--active) {
  background: rgba(37, 99, 235, 0.25);
}

.theme-dark .device-table-card :deep(.q-menu) {
  background: #252526;
  color: #e5e7eb;
}

.theme-dark .device-table-card :deep(.q-menu .q-item) {
  color: #e5e7eb;
}

.theme-dark .device-table-card :deep(.q-menu .q-item--active) {
  background: rgba(37, 99, 235, 0.25);
}

/* ===== Светлая тема ===== */
.device-table-card :deep(.q-table thead th) {
  color: #0f172a;
  border-color: rgba(148, 163, 184, 0.2);
}

.device-table-card :deep(.q-table tbody td) {
  color: #0f172a;
  border-color: rgba(148, 163, 184, 0.1);
}

.device-table-card :deep(.q-field__label) {
  color: rgba(15, 23, 42, 0.6);
}

.device-table-card :deep(.q-field__native),
.device-table-card :deep(.q-field__input) {
  color: #0f172a;
}

.device-table-card :deep(.q-field__marginal) {
  color: #64748b;
}

.table-head {
  padding: 8px 12px;
}

.device-toolbar {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
  padding: 8px 12px;
}

.filter-select {
  min-width: 140px;
}

.search-input {
  min-width: 240px;
}

.table-body {
  flex: 1;
  min-height: 0;
  overflow: auto;
  padding: 0;
}

.empty {
  padding: 32px;
  text-align: center;
  color: #94a3b8;
  font-size: 14px;
}

.theme-dark .empty {
  color: #64748b;
}

.device-table {
  width: 100%;
}

.device-table :deep(.q-table__top),
.device-table :deep(.q-table__bottom) {
  display: none;
}

.device-table :deep(.q-table__middle table) {
  width: 100%;
}

.col-head {
  cursor: pointer;
  user-select: none;
}

.col-head:hover {
  background: rgba(37, 99, 235, 0.08);
}

.theme-dark .col-head:hover {
  background: rgba(37, 99, 235, 0.15);
}

.row-selected {
  background: rgba(33, 150, 243, 0.12);
}

.cell-input {
  width: 100%;
}

.cell-input :deep(.q-field__control) {
  min-height: 24px;
}

.template-name {
  font-size: 12px;
}

.actions-col {
  white-space: nowrap;
}

.table-foot {
  padding: 8px 12px;
}

.selection-info {
  font-size: 12px;
  color: #64748b;
}

.theme-dark .selection-info {
  color: #94a3b8;
}
</style>
