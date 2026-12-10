<template>
  <div class="part-table-panel" :class="{ 'theme-dark': dark }">
    <q-table :dark="dark" :rows="rows" :columns="columns" row-key="instanceId" dense flat
      virtual-scroll :virtual-scroll-item-size="32" :virtual-scroll-sticky-size-start="32"
      :pagination="{ rowsPerPage: 0 }" :rows-per-page-options="[0]" hide-pagination
      selection="multiple" :selected="selectedRows" @update:selected="onTableSelection" class="part-table">

      <template v-slot:top>
        <div class="table-toolbar">
          <div class="toolbar-row">
            <PanelButton icon="select_all" label="Выделить все части" color="info"
              @click="$emit('select-all-parts')" />
            <PanelButton icon="visibility" label="Показать на холсте"
              :disable="!selectedRows.length"
              @click="$emit('focus-selected')" />
          </div>
        </div>
      </template>

      <template v-slot:top-right>
        <div class="table-foot row items-center">
          <span class="selection-info">Всего частей: {{ rows.length }} · Выбрано: {{ selectedRows.length }}</span>
        </div>
      </template>

      <template v-slot:header-cell="headerProps">
        <q-th :props="headerProps" class="col-head" @click.stop="sortBy(headerProps.col.name)">
          {{ headerProps.col.label }}
        </q-th>
      </template>

      <template v-slot:body-cell-bco="cellProps">
        <q-td :props="cellProps">
          <span class="bco-value">{{ cellProps.row.bco }}</span>
        </q-td>
      </template>

      <template v-slot:body-cell-deviceName="cellProps">
        <q-td :props="cellProps">
          <span class="device-name">{{ cellProps.row.deviceName }}</span>
        </q-td>
      </template>

      <template v-slot:body-cell-templateName="cellProps">
        <q-td :props="cellProps">
          <span class="template-name">{{ cellProps.row.templateName }}</span>
        </q-td>
      </template>

      <template v-slot:body-cell-partName="cellProps">
        <q-td :props="cellProps">
          <q-badge :color="getPartColor(cellProps.row.partIndex)" :label="cellProps.row.partName" dense />
        </q-td>
      </template>

      <template v-slot:body-cell-symbol="cellProps">
        <q-td :props="cellProps">
          <span class="symbol-code">{{ cellProps.row.symbol }}</span>
        </q-td>
      </template>

      <template v-slot:body-cell-pins="cellProps">
        <q-td :props="cellProps">
          <span class="pins-value">{{ cellProps.row.pins }}</span>
        </q-td>
      </template>

      <template v-slot:body-cell-x="cellProps">
        <q-td :props="cellProps" class="text-center">
          {{ Math.round(cellProps.row.x) }}
        </q-td>
      </template>

      <template v-slot:body-cell-y="cellProps">
        <q-td :props="cellProps" class="text-center">
          {{ Math.round(cellProps.row.y) }}
        </q-td>
      </template>

      <template v-slot:body-cell-actions="cellProps">
        <q-td :props="cellProps" class="actions-col">
          <q-btn dense flat size="sm" icon="my_location" title="Найти на холсте"
            @click.stop="$emit('focus-instance', cellProps.row.instanceId)" />
          <q-btn dense flat size="sm" icon="select_all" title="Выделить все части аппарата"
            @click.stop="$emit('select-device-parts', cellProps.row.deviceId)" />
        </q-td>
      </template>
    </q-table>
  </div>
</template>

<script setup>
import { computed } from 'vue';
import { getAllDeviceTemplates, getDeviceTemplatePart } from '../pages/DeviceLibrary.js';
import PanelButton from './PanelButton.vue';

const props = defineProps({
  dark: { type: Boolean, default: false },
  devices: { type: Array, default: () => [] },
  deviceInstances: { type: Function, default: () => () => [] },
  allShapes: { type: Array, default: () => [] },
  selectedPartIds: { type: Array, default: () => [] },
});

const emit = defineEmits([
  'select-all-parts',
  'focus-selected',
  'focus-instance',
  'select-device-parts',
  'update:selected-part-ids',
]);

const templateMap = computed(() => {
  const map = {};
  for (const tpl of getAllDeviceTemplates()) map[tpl.templateId] = tpl;
  return map;
});

const rows = computed(() => {
  const map = templateMap.value;
  const shapeList = props.allShapes || [];
  const result = [];

  for (const shape of shapeList) {
    if (shape.type !== 'component' || !shape.deviceId || !shape.partId) continue;

    const device = props.devices.find((d) => d.deviceId === shape.deviceId);
    if (!device) continue;

    const template = map[device.templateId];
    if (!template || !Array.isArray(template.parts)) continue;

    const part = template.parts.find((p) => p.partId === shape.partId);
    if (!part) continue;

    const partIndex = template.parts.indexOf(part);

    result.push({
      instanceId: shape.id,
      deviceId: device.deviceId,
      bco: device.bco || '',
      deviceName: device.name || '',
      templateId: device.templateId,
      templateName: template.name || '',
      partId: part.partId,
      partName: part.name || '',
      partIndex,
      symbol: part.ugoCode || '',
      pins: (part.activePins || []).join(', '),
      x: shape.x || 0,
      y: shape.y || 0,
      createdAt: device.createdAt || 0,
    });
  }

  // Сортировка: по БЦО, затем по номеру части
  result.sort((a, b) => {
    const bcoCompare = String(a.bco).localeCompare(String(b.bco), 'ru');
    if (bcoCompare !== 0) return bcoCompare;
    return a.partIndex - b.partIndex;
  });

  return result;
});

const columns = [
  { key: 'bco', label: 'БЦО', field: 'bco', sortable: true, width: 70 },
  { key: 'deviceName', label: 'Название', field: 'deviceName', sortable: true, width: 160 },
  { key: 'templateName', label: 'Шаблон', field: 'templateName', sortable: false, width: 160 },
  { key: 'partName', label: 'Часть', field: 'partName', sortable: true, width: 140 },
  { key: 'symbol', label: 'Символ', field: 'symbol', sortable: false, width: 120 },
  { key: 'pins', label: 'Выводы', field: 'pins', sortable: false, width: 100 },
  { key: 'x', label: 'X', field: 'x', sortable: true, width: 60 },
  { key: 'y', label: 'Y', field: 'y', sortable: true, width: 60 },
  { key: 'actions', label: 'Действия', field: '', sortable: false, width: 88 },
];

// === Селекция ===
const selected = computed({
  get: () => props.selectedPartIds || [],
  set: (value) => emit('update:selected-part-ids', value),
});

function isPartSelected(instanceId) {
  return selected.value.includes(instanceId);
}

const selectedRows = computed(() => {
  return rows.value.filter((r) => isPartSelected(r.instanceId));
});

function onTableSelection(rows) {
  const partIds = (rows || []).map((row) => row.instanceId);
  selected.value = partIds;
}

function sortBy(key) {
  // Сортировка отключена — порядок задан computed
}

function getPartColor(index) {
  const colors = ['primary', 'secondary', 'accent', 'purple', 'teal', 'orange'];
  return colors[index % colors.length];
}
</script>

<style scoped>
.part-table-panel {
  width: 100%;
  height: 100%;
  min-height: 0;
  display: flex;
  flex-direction: column;
  overflow: hidden;
  background: #ffffff;
  color: #0f172a;
}

.part-table-panel.theme-dark {
  background: #252526;
  color: #e5e7eb;
}

.part-table-panel.theme-dark :deep(.q-table__container),
.part-table-panel.theme-dark :deep(.q-table__card) {
  background: transparent;
  color: #e5e7eb;
}

.part-table-panel.theme-dark :deep(.q-table thead tr),
.part-table-panel.theme-dark :deep(.q-table tbody td) {
  color: #e5e7eb;
}

.part-table-panel.theme-dark :deep(thead th) {
  color: #cbd5e1;
  border-color: rgba(148, 163, 184, 0.25);
}

.part-table-panel.theme-dark :deep(tbody td) {
  color: #e5e7eb;
  border-color: rgba(148, 163, 184, 0.15);
}

.part-table-panel.theme-dark .selection-info {
  color: #94a3b8;
}

.part-table {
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

.toolbar-row {
  display: flex;
  align-items: center;
  gap: 6px;
  flex-wrap: wrap;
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

.selection-info {
  font-size: 12px;
  color: #64748b;
}

.bco-value {
  font-weight: 600;
  font-family: monospace;
  color: #1d4ed8;
}

.theme-dark .bco-value {
  color: #60a5fa;
}

.device-name {
  font-size: 12px;
}

.template-name {
  font-size: 11px;
  color: #64748b;
}

.theme-dark .template-name {
  color: #94a3b8;
}

.symbol-code {
  font-family: monospace;
  font-size: 11px;
  background: rgba(148, 163, 184, 0.15);
  padding: 1px 4px;
  border-radius: 3px;
}

.theme-dark .symbol-code {
  background: rgba(148, 163, 184, 0.25);
  color: #cbd5e1;
}

.pins-value {
  font-size: 11px;
  font-family: monospace;
  color: #059669;
}

.theme-dark .pins-value {
  color: #34d399;
}
</style>
