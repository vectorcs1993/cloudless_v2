<template>
  <div class="device-table-panel" :class="{ 'theme-dark': dark }">
    <q-table :dark="dark" :rows="rows" :columns="columns" row-key="deviceId" dense flat
      virtual-scroll :virtual-scroll-item-size="32" :virtual-scroll-sticky-size-start="32"
      :pagination="{ rowsPerPage: 0 }" :rows-per-page-options="[0]" hide-pagination
      selection="multiple" :selected="selectedRows" @update:selected="onTableSelection"
      @row-click="onRowClick" class="device-table">

      <template v-slot:top>
        <div class="table-toolbar">
          <div class="toolbar-row">
            <PanelButton icon="add" label="Добавить" @click="$emit('create-device')" />
            <PanelButton icon="delete" label="Удалить" color="secondary" :disable="!selectedRows.length"
              @click="$emit('delete-selected', selectedRows)" />
            <PanelButton icon="content_copy" label="Части" color="info" :disable="!selectedRows.length"
              @click="$emit('select-parts', selectedRows)" />
          </div>
        </div>
      </template>

      <template v-slot:top-right>
        <div class="table-foot row items-center">
          <span class="selection-info">Всего: {{ devices.length }} · Выбрано: {{ selectedRows.length }}</span>
        </div>
      </template>

      <template v-slot:header-cell="headerProps">
        <q-th :props="headerProps" class="col-head" @click.stop="sortBy(headerProps.col.name)">
          {{ headerProps.col.label }}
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
          <q-btn dense flat size="sm" icon="select_all" title="Выделить на холсте"
            @click.stop="$emit('select-devices', [cellProps.row.deviceId])" />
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
import { computed } from 'vue';
import { getAllDeviceTemplates } from '../pages/DeviceLibrary.js';
import PanelButton from './PanelButton.vue';

const props = defineProps({
  dark: { type: Boolean, default: false },
  devices: { type: Array, default: () => [] },
  deviceInstances: { type: Function, default: () => () => [] },
  selectedDeviceIds: { type: Array, default: () => [] },
});

const emit = defineEmits([
  'create-device',
  'delete-selected',
  'delete-single',
  'rename',
  'select-parts',
  'select-devices',
  'focus-device',
  'update:selected-device-ids',
]);

const deviceMap = computed(() => {
  const map = {};
  for (const tpl of getAllDeviceTemplates()) map[tpl.templateId] = tpl;
  return map;
});

const rows = computed(() => {
  const map = deviceMap.value;
  return props.devices.map((device) => {
    const tpl = map[device.templateId];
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
  });
});

const columns = [
  { key: 'bco', label: 'БЦО', field: 'bco', sortable: true },
  { key: 'name', label: 'Название', field: 'name', sortable: true },
  { key: 'templateName', label: 'Шаблон', field: 'templateName', sortable: false },
  { key: 'category', label: 'Категория', field: 'category', sortable: false },
  { key: 'partsCount', label: 'Части', field: 'partsCount', sortable: true },
  { key: 'actions', label: 'Действия', field: '', sortable: false },
];

// === ТОЧНО КАК В WIRETABLEPANEL ===
const selected = computed({
  get: () => props.selectedDeviceIds || [],
  set: (value) => emit('update:selected-device-ids', value),
});

function isDeviceSelected(deviceId) {
  return selected.value.includes(deviceId);
}

const selectedRows = computed(() => rows.value.filter((r) => isDeviceSelected(r.deviceId)));

function onTableSelection(rows) {
  const deviceIds = (rows || []).map((row) => row.deviceId);
  selected.value = deviceIds;
  // Emit для синхронизации с холстом
  if (deviceIds.length) {
    emit('select-devices', deviceIds);
  }
}

function onRowClick(evt, row) {
  // Клик по строке — выделяем устройство на холсте
  const ctrl = evt.ctrlKey || evt.metaKey;
  const shift = evt.shiftKey;
  const deviceId = row.deviceId;

  if (ctrl) {
    // Toggle
    const current = selected.value || [];
    const idx = current.indexOf(deviceId);
    if (idx >= 0) {
      current.splice(idx, 1);
    } else {
      current.push(deviceId);
    }
    selected.value = current;
    emit('select-devices', current);
  } else if (shift) {
    // Range — добавляем все от последнего до текущего
    const allDeviceIds = rows.map((r) => r.deviceId);
    const lastIdx = allDeviceIds.lastIndexOf(selected.value?.[selected.value.length - 1]);
    const currIdx = allDeviceIds.indexOf(deviceId);
    if (lastIdx >= 0) {
      const start = Math.min(lastIdx, currIdx);
      const end = Math.max(lastIdx, currIdx);
      const range = allDeviceIds.slice(start, end + 1);
      selected.value = range;
      emit('select-devices', range);
    }
  } else {
    // Single select
    selected.value = [deviceId];
    emit('select-devices', [deviceId]);
  }
}

function sortBy(key) {
  // Сортировка отключена
}

function getCategoryColor(cat) {
  switch (cat) {
    case 'power': return 'red';
    case 'control': return 'blue';
    default: return 'grey';
  }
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
