<template>
  <div class="device-table-panel" :class="{ 'theme-dark': dark }">
    <q-table :dark="dark" :rows="filtered" :columns="visibleColumns" row-key="deviceId" dense flat
      virtual-scroll :virtual-scroll-item-size="32" :virtual-scroll-sticky-size-start="32"
      :pagination="{ rowsPerPage: 0 }" :rows-per-page-options="[0]" hide-pagination
      selection="multiple" :selected="selectedRows" @update:selected="onTableSelection" class="device-table">

      <template v-slot:top>
        <div class="table-toolbar">
          <div class="toolbar-row">
            <PanelInput :dark="dark" v-model="search" label="Поиск по БЦО / названию" class="search-input" clearable>
              <template #prepend><q-icon name="search" /></template>
            </PanelInput>
            <PanelSelect :dark="dark" v-model="activeFilter" :options="categoryOptions" option-label="label" option-value="value"
              emit-value map-options label="Категория" class="filter-select" />
          </div>
          <div class="toolbar-actions">
            <PanelButton icon="add" label="Добавить" @click="$emit('create-device')" />
            <PanelButton icon="delete" label="Удалить" color="secondary" :disable="!selected.length"
              @click="$emit('delete-selected', selected)" />
            <PanelButton icon="content_copy" label="Части" color="info" :disable="!selected.length"
              @click="$emit('select-parts', selected)" />
            <PanelButton icon="file_download" label="CSV" @click="exportCSV" />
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
          <span class="selection-info">Всего: {{ devices.length }} · Выбрано: {{ selected.length }}</span>
        </div>
      </template>

      <template v-slot:header-cell="headerProps">
        <q-th :props="headerProps" class="col-head" @click.stop="sortBy(headerProps.col.name)">
          {{ headerProps.col.label }}
          <q-icon v-if="sortKey === headerProps.col.name" :name="sortDesc ? 'arrow_downward' : 'arrow_upward'" size="12px" />
        </q-th>
      </template>

      <template v-slot:body-cell-bco="cellProps">
        <q-td :props="cellProps">
          <q-input :dark="dark" dense borderless class="cell-input" :model-value="cellProps.row.bco"
            @change="(v) => $emit('rename', { deviceId: cellProps.row.deviceId, bco: v, name: cellProps.row.name })" />
        </q-td>
      </template>

      <template v-slot:body-cell-name="cellProps">
        <q-td :props="cellProps">
          <q-input :dark="dark" dense borderless class="cell-input" :model-value="cellProps.row.name"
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
            @click.stop="$emit('focus-device', cellProps.row.deviceId)" />
          <q-btn dense flat size="sm" icon="select_all" title="Выделить все части"
            @click.stop="$emit('select-parts', [cellProps.row])" />
          <q-btn dense flat size="sm" icon="edit" title="Переименовать"
            @click.stop="$emit('rename', { deviceId: cellProps.row.deviceId, bco: cellProps.row.bco, name: cellProps.row.name })" />
          <q-btn dense flat size="sm" icon="delete" color="negative" title="Удалить"
            @click.stop="$emit('delete-single', cellProps.row.deviceId)" />
        </q-td>
      </template>
    </q-table>
  </div>
</template>

<script setup>
import { ref, computed, watch } from 'vue';
import { getAllDeviceTemplates } from '../pages/DeviceLibrary.js';
import PanelButton from './PanelButton.vue';
import PanelInput from './PanelInput.vue';
import PanelSelect from './PanelSelect.vue';

const props = defineProps({
  dark: { type: Boolean, default: false },
  devices: { type: Array, default: () => [] },
  deviceInstances: { type: Function, default: () => () => [] },
});

const emit = defineEmits([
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

watch(() => props.devices, () => { selected.value = []; });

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
  const templates = getAllDeviceTemplates();
  const cats = [...new Set(props.devices.map((d) => templates.find((t) => t.templateId === d.templateId)?.category || 'power'))];
  return [
    { value: 'all', label: 'Все' },
    ...cats.map((c) => ({ value: c, label: c === 'power' ? 'Силовые' : c === 'control' ? 'Управление' : c })),
  ];
});

const deviceMap = computed(() => {
  const map = {};
  for (const tpl of getAllDeviceTemplates()) map[tpl.templateId] = tpl;
  return map;
});

const tableRows = computed(() => props.devices.map((device) => {
  const tpl = deviceMap.value[device.templateId];
  return {
    deviceId: device.deviceId,
    bco: device.bco || '',
    name: device.name || '',
    templateId: device.templateId || '',
    templateName: tpl?.name || 'Неизвестный шаблон',
    category: tpl?.category || 'power',
    partsCount: props.deviceInstances(device.deviceId)?.length || 0,
    createdAt: device.createdAt || 0,
  };
}));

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
  if (cat && cat !== 'all') rows = rows.filter((r) => r.category === cat);
  if (sortKey.value) {
    const key = sortKey.value;
    const dir = sortDesc.value ? -1 : 1;
    rows = [...rows].sort((a, b) => {
      const va = a[key];
      const vb = b[key];
      if (typeof va === 'number' && typeof vb === 'number') return (va - vb) * dir;
      return String(va || '').localeCompare(String(vb || '')) * dir;
    });
  }
  return rows;
});

function sortBy(key) {
  if (!key) return;
  if (sortKey.value === key) sortDesc.value = !sortDesc.value;
  else { sortKey.value = key; sortDesc.value = false; }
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
.device-table-panel {
  width: 100%;
  height: 100%;
  min-height: 0;
  display: flex;
  flex-direction: column;
  overflow: hidden;
  background: #ffffff;
  color: #0f172a;
}

.device-table-panel.theme-dark {
  background: #252526;
  color: #e5e7eb;
}

.device-table-panel.theme-dark :deep(.q-table__container),
.device-table-panel.theme-dark :deep(.q-table__card) {
  background: transparent;
  color: #e5e7eb;
}

.device-table-panel.theme-dark :deep(.q-table thead tr),
.device-table-panel.theme-dark :deep(.q-table tbody td) {
  color: #e5e7eb;
}

.device-table-panel.theme-dark :deep(thead th) {
  color: #cbd5e1;
  border-color: rgba(148, 163, 184, 0.25);
}

.device-table-panel.theme-dark :deep(tbody td) {
  color: #e5e7eb;
  border-color: rgba(148, 163, 184, 0.15);
}

.device-table-panel.theme-dark .selection-info {
  color: #94a3b8;
}

.device-table {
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

.selection-info {
  font-size: 12px;
  color: #64748b;
}
</style>
