<template>
  <q-dialog :model-value="modelValue" :dark="dark" maximized @update:model-value="(v) => $emit('update:modelValue', v)">
    <q-card class="device-table-card column" :class="{ 'theme-dark': dark }" :dark="dark">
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
        <PanelInput :dark="dark" v-model="search" label="Поиск по БЦО / названию" class="search-input"
          clearable>
          <template #prepend><q-icon name="search" /></template>
        </PanelInput>

        <PanelSelect :dark="dark" v-model="activeFilter" :options="categoryOptions"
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
                  <q-checkbox :dark="dark" :model-value="!hiddenColumns.includes(col.key)" @click.stop="toggleColumn(col.key)" />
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
        <q-table :dark="dark" :rows="filtered" :columns="visibleColumns" row-key="deviceId" dense flat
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
import PanelSelect from './PanelSelect.vue';

const props = defineProps({
  modelValue: { type: Boolean, default: false },
  dark: { type: Boolean, default: false },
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
  width: 100%;
  height: 100%;
  max-height: 100vh;
  display: flex !important;
  flex-direction: column !important;
  overflow: hidden;
  background: #ffffff;
  color: #0f172a;
}

.device-table-card.theme-dark {
  background: #252526;
  color: #e5e7eb;
}

.device-table-card.theme-dark .table-body {
  background: #1e1e1e;
}

.device-table-card.theme-dark :deep(.q-table__container),
.device-table-card.theme-dark :deep(.q-table__card) {
  background: transparent;
  color: #e5e7eb;
}

.device-table-card.theme-dark :deep(.q-table thead tr),
.device-table-card.theme-dark :deep(.q-table tbody td) {
  color: #e5e7eb;
}

.device-table-card.theme-dark :deep(thead th) {
  color: #cbd5e1;
  border-color: rgba(148, 163, 184, 0.25);
}

.device-table-card.theme-dark :deep(tbody td) {
  color: #e5e7eb;
  border-color: rgba(148, 163, 184, 0.15);
}

.device-table-card.theme-dark :deep(.q-expansion-item__container) {
  background: #252526;
}

.device-table-card.theme-dark .row-selected {
  background: rgba(96, 165, 250, 0.18);
}

.device-table-card.theme-dark .selection-info,
.device-table-card.theme-dark .empty {
  color: #94a3b8;
}

.table-head {
  flex-shrink: 0;
}

.device-toolbar {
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

.device-toolbar > * {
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

.device-table {
  font-size: 12px;
  width: 100%;
}

.col-head {
  cursor: pointer;
  white-space: nowrap;
  user-select: none;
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
