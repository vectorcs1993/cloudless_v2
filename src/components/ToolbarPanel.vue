<template>
  <div class="toolbar-panel" :class="{ 'theme-dark': dark }">
    <div class="toolbar-row">

      <q-btn dense flat icon="undo" :title="toolTooltips.undo" :disable="!canUndo" @click="$emit('undo')" />
      <q-btn dense flat icon="redo" :title="toolTooltips.redo" :disable="!canRedo" @click="$emit('redo')" />
      <!-- <q-btn dense flat icon="rotate_right" :title="toolTooltips.rotate" :disable="!selectionCount" @click="$emit('rotate')" />
      <q-btn dense flat icon="content_copy" :title="toolTooltips.duplicate" :disable="!selectionCount" @click="$emit('duplicate')" />
      <q-btn dense flat icon="delete" color="negative" :title="toolTooltips.delete" :disable="!selectionCount" @click="$emit('delete')" /> -->

      <q-separator vertical inset />

      <q-btn-group flat class="tool-group">
        <q-btn v-for="t in tools" :key="t.value" dense flat :icon="t.icon" :title="toolTooltips[t.value]"
          :color="tool === t.value ? 'primary' : undefined" @click="$emit('tool', t.value)" />
      </q-btn-group>

      <q-separator vertical inset />



      <q-btn dense flat icon="pin" title="Нумерация проводов…" @click="$emit('wire-numbering')" />
      <q-btn dense flat icon="table_chart" title="Таблица проводов…" @click="$emit('wire-table')" />
      <q-btn dense flat :icon="showWireLabels ? 'label' : 'label_off'" title="Показать/скрыть номера проводов"
        :color="showWireLabels ? 'primary' : undefined" @click="$emit('toggle-wire-labels')" />
      <q-btn dense flat icon="devices" title="Таблица аппаратов…" @click="$emit('device-table')" />
      <q-btn dense flat icon="format_list_numbered" title="Маркировка аппаратов…" @click="$emit('device-numbering')" />
      <q-btn dense flat :icon="showDeviceLabels ? 'label' : 'label_off'" title="Показать/скрыть маркировку аппаратов"
        :color="showDeviceLabels ? 'primary' : undefined" @click="$emit('toggle-device-labels')" />

      <q-separator vertical inset />

      <div class="style-controls">
        <span class="ctrl-label">Обводка</span>
        <PanelInput :dark="dark" type="color" class="color-input" :model-value="stroke"
          @update:model-value="(v) => $emit('update:stroke', v)" />
        <PanelInput :dark="dark" type="number" class="num-input" :model-value="strokeWidth" min="0.5" step="0.5"
          @update:model-value="(v) => $emit('update:strokeWidth', Number(v))" />
        <span class="ctrl-label">Заливка</span>
        <PanelInput :dark="dark" type="color" class="color-input" :model-value="fill === 'none' ? '#ffffff' : fill"
          @update:model-value="(v) => $emit('update:fill', v)" />
        <q-btn dense flat icon="format_color_reset" :title="toolTooltips.noFill" :color="fill === 'none' ? 'primary' : undefined"
          @click="$emit('update:fill', 'none')" />
      </div>

      <q-space />

      <q-btn dense flat icon="zoom_in" :title="toolTooltips.zoomIn" @click="$emit('zoom-in')" />
      <span class="zoom-label">{{ zoom }}%</span>
      <q-btn dense flat icon="zoom_out" :title="toolTooltips.zoomOut" @click="$emit('zoom-out')" />
      <q-btn dense flat icon="fit_screen" :title="toolTooltips.zoomFit" @click="$emit('zoom-fit')" />

      <q-separator vertical inset />

      <q-btn dense flat icon="grid_on" :title="toolTooltips.toggleGrid" :color="showGrid ? 'primary' : undefined" @click="$emit('toggle-grid')" />
      <q-btn dense flat icon="control_point" :title="toolTooltips.toggleSnap" :color="snapEnabled ? 'primary' : undefined"
        @click="$emit('toggle-snap')" />
      <q-btn dense flat icon="tune" :title="toolTooltips.settings" @click="$emit('settings')" />
      <q-btn dense flat :icon="dark ? 'light_mode' : 'dark_mode'" :title="toolTooltips.toggleDark" @click="$emit('toggle-dark')" />

      <q-separator vertical inset />

      <template v-if="selectionCount > 1">
        <span class="ctrl-label">Выравнивание</span>
        <q-btn dense flat icon="align_horizontal_left" :title="toolTooltips.alignLeft" @click="$emit('align', 'left')" />
        <q-btn dense flat icon="align_horizontal_center" :title="toolTooltips.alignCenter" @click="$emit('align', 'center')" />
        <q-btn dense flat icon="align_horizontal_right" :title="toolTooltips.alignRight" @click="$emit('align', 'right')" />
        <q-btn dense flat icon="align_vertical_top" :title="toolTooltips.alignTop" @click="$emit('align', 'top')" />
        <q-btn dense flat icon="align_vertical_center" :title="toolTooltips.alignMiddle" @click="$emit('align', 'middle')" />
        <q-btn dense flat icon="align_vertical_bottom" :title="toolTooltips.alignBottom" @click="$emit('align', 'bottom')" />
        <q-separator vertical inset />
        <q-btn dense flat icon="horizontal_distribute" :title="toolTooltips.distributeH" @click="$emit('distribute', 'h')" />
        <q-btn dense flat icon="vertical_distribute" :title="toolTooltips.distributeV" @click="$emit('distribute', 'v')" />
        <q-separator vertical inset />
        <q-btn dense flat icon="workspaces" :title="toolTooltips.group" @click="$emit('group')" />
        <q-btn dense flat icon="call_split" :title="toolTooltips.ungroup" @click="$emit('ungroup')" />
      </template>
    </div>
  </div>
</template>

<script setup>
import { computed } from 'vue';
import { getToolbarTooltip } from './Tooltips';
import PanelInput from './PanelInput.vue';

const props = defineProps({
  tool: { type: String, default: 'select' },
  dark: { type: Boolean, default: false },
  stroke: { type: String, default: '#000000' },
  strokeWidth: { type: [String, Number], default: 2 },
  fill: { type: String, default: 'none' },
  canUndo: { type: Boolean, default: false },
  canRedo: { type: Boolean, default: false },
  selectionCount: { type: Number, default: 0 },
  zoom: { type: Number, default: 100 },
  showGrid: { type: Boolean, default: true },
  snapEnabled: { type: Boolean, default: true },
  showWireLabels: { type: Boolean, default: true },
  showDeviceLabels: { type: Boolean, default: true },
});

defineEmits([
  'tool', 'update:stroke', 'update:strokeWidth', 'update:fill',
  'undo', 'redo', 'rotate', 'duplicate', 'delete',
  'zoom-in', 'zoom-out', 'zoom-fit',
  'toggle-grid', 'toggle-snap', 'toggle-dark', 'settings',
  'align', 'distribute', 'group', 'ungroup',
  'wire-numbering', 'wire-table', 'toggle-wire-labels', 'device-table', 'device-numbering', 'toggle-device-labels',
]);

const tools = [
  { value: 'select', label: 'Выделение', icon: 'near_me', key: 'V' },
  { value: 'line', label: 'Линия', icon: 'show_chart', key: 'L' },
  { value: 'rect', label: 'Прямоугольник', icon: 'crop_square', key: 'R' },
  { value: 'circle', label: 'Круг', icon: 'circle', key: 'C' },
  { value: 'ellipse', label: 'Эллипс', icon: 'radio_button_unchecked', key: 'E' },
  { value: 'text', label: 'Текст', icon: 'title', key: 'T' },
  { value: 'polyline', label: 'Ломаная', icon: 'polyline', key: 'P' },
  { value: 'freehand', label: 'Кривая', icon: 'gesture', key: 'F' },
  { value: 'wire', label: 'Провод', icon: 'cable', key: 'W' },
];

const toolTooltips = computed(() => ({
  select: getToolbarTooltip('tool_select'),
  line: getToolbarTooltip('tool_line'),
  rect: getToolbarTooltip('tool_rect'),
  circle: getToolbarTooltip('tool_circle'),
  ellipse: getToolbarTooltip('tool_ellipse'),
  text: getToolbarTooltip('tool_text'),
  polyline: getToolbarTooltip('tool_polyline'),
  freehand: getToolbarTooltip('tool_freehand'),
  wire: getToolbarTooltip('tool_wire'),
  undo: getToolbarTooltip('undo'),
  redo: getToolbarTooltip('redo'),
  rotate: getToolbarTooltip('rotate'),
  duplicate: getToolbarTooltip('duplicate'),
  delete: getToolbarTooltip('delete'),
  zoomIn: getToolbarTooltip('zoomIn'),
  zoomOut: getToolbarTooltip('zoomOut'),
  zoomFit: getToolbarTooltip('zoomFit'),
  toggleGrid: getToolbarTooltip('toggleGrid'),
  toggleSnap: getToolbarTooltip('toggleSnap'),
  settings: getToolbarTooltip('settings'),
  toggleDark: getToolbarTooltip('toggleDark'),
  alignLeft: getToolbarTooltip('alignLeft'),
  alignCenter: getToolbarTooltip('alignCenter'),
  alignRight: getToolbarTooltip('alignRight'),
  alignTop: getToolbarTooltip('alignTop'),
  alignMiddle: getToolbarTooltip('alignMiddle'),
  alignBottom: getToolbarTooltip('alignBottom'),
  distributeH: getToolbarTooltip('distributeH'),
  distributeV: getToolbarTooltip('distributeV'),
  group: getToolbarTooltip('group'),
  ungroup: getToolbarTooltip('ungroup'),
  noFill: getToolbarTooltip('noFill'),
}));
</script>

<style scoped>
.toolbar-panel {
  background: #ffffff;
  border-bottom: 1px solid #e2e8f0;
  color: #0f172a;
}

.toolbar-panel.theme-dark {
  background: #252526;
  border-color: #3a3a3a;
  color: #e5e7eb;
}

.toolbar-row {
  display: flex;
  align-items: center;
  gap: 3px;
  padding: 4px 8px;
  flex-wrap: wrap;
  min-height: 42px;
}

.tool-group :deep(.q-btn) {
  border-radius: 6px;
}

.style-controls {
  display: flex;
  align-items: center;
  gap: 6px;
  flex-wrap: wrap;
}

.ctrl-label {
  font-size: 11px;
  color: #64748b;
  margin-left: 4px;
}

.theme-dark .ctrl-label {
  color: #94a3b8;
}

.color-input {
  width: 42px;
}

.num-input {
  width: 58px;
}

.zoom-label {
  font-size: 12px;
  min-width: 42px;
  text-align: center;
  font-variant-numeric: tabular-nums;
  color: #475569;
}

.theme-dark .zoom-label {
  color: #cbd5e1;
}
</style>
