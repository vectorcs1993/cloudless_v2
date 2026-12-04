<template>
  <div class="status-bar" :class="{ 'theme-dark': dark }">
    <span class="status-item" :title="tooltips.toolTooltip">
      <q-icon name="build" size="13px" />
      {{ toolLabel }}
    </span>

    <span class="status-item" :title="tooltips.coordXTooltip">
      X: {{ px }} px / {{ mmX }} мм
    </span>

    <span class="status-item" :title="tooltips.coordYTooltip">
      Y: {{ py }} px / {{ mmY }} мм
    </span>

    <span class="status-item" :title="tooltips.zoomTooltip">
      <q-icon name="zoom_in" size="13px" />
      {{ Math.round(zoom * 100) }}%
    </span>

    <span class="status-item" :title="tooltips.gridTooltip">
      <q-icon name="grid_on" size="13px" />
      Сетка: {{ gridStep }} px
    </span>

    <span class="status-item" :title="tooltips.snapTooltip">
      <q-icon name="control_point" size="13px" />
      Привязка: {{ snapStep }} px
    </span>

    <span class="status-item" :title="tooltips.shapesTooltip">
      <q-icon name="layers" size="13px" />
      Фигур: {{ totalShapes }}
    </span>

    <span class="status-item" v-if="selectionCount" :title="tooltips.selectionTooltip">
      <q-icon name="check_box" size="13px" />
      Выбрано: {{ selectionCount }}
    </span>

    <span class="status-item" :class="{ snapped: snapped }" :title="tooltips.snapStatusTooltip">
      <q-icon :name="snapped ? 'link' : 'link_off'" size="13px" />
      {{ snapped ? `Привязка: ${snapTypeLabel}` : 'Привязка' }}
    </span>

    <span v-if="pendingWire" class="status-item warning" :title="tooltips.pendingWireTooltip">
      <q-icon name="cable" size="13px" />
      Прокладка: клик — вершина, терминал/провод — завершение · Пробел/Shift — направление · Enter/Esc
    </span>

    <!-- Подсказка текущего (активного) инструмента -->
    <div class="status-hints">
      <span class="hint-chip active" :title="activeHint">{{ activeHint }}</span>
    </div>
  </div>
</template>

<script setup>
import { computed } from 'vue';
import { createTooltipMap, SNAP_LABELS } from './Tooltips';

const props = defineProps({
  dark: { type: Boolean, default: false },
  cursor: { type: Object, default: () => ({ x: 0, y: 0 }) },
  tool: { type: String, default: 'select' },
  zoom: { type: Number, default: 1 },
  mmPerPx: { type: Number, default: 2 },
  gridStep: { type: Number, default: 50 },
  snapStep: { type: Number, default: 10 },
  selectionCount: { type: Number, default: 0 },
  totalShapes: { type: Number, default: 0 },
  snapped: { type: Boolean, default: false },
  snapType: { type: String, default: '' },
  pendingWire: { type: Boolean, default: false },
});

const TOOL_LABELS = {
  select: 'Выделение',
  line: 'Линия',
  rect: 'Прямоугольник',
  circle: 'Круг',
  ellipse: 'Эллипс',
  text: 'Текст',
  polyline: 'Ломаная',
  freehand: 'Кривая',
  wire: 'Провод',
};

const toolLabel = computed(() => TOOL_LABELS[props.tool] || props.tool);
const px = computed(() => Math.round(props.cursor?.x || 0));
const py = computed(() => Math.round(props.cursor?.y || 0));
const mmX = computed(() => (Number(props.cursor?.x || 0) * props.mmPerPx).toFixed(1));
const mmY = computed(() => (Number(props.cursor?.y || 0) * props.mmPerPx).toFixed(1));
const snapTypeLabel = computed(() => SNAP_LABELS[props.snapType] || props.snapType || '');
const tooltips = computed(() => createTooltipMap(props));
const activeHint = computed(() => tooltips.value.toolTooltip);
</script>

<style scoped>
.status-bar {
  display: flex;
  align-items: center;
  gap: 16px;
  padding: 3px 10px;
  font-size: 11px;
  background: #f8fafc;
  border-top: 1px solid #e2e8f0;
  color: #475569;
  overflow: hidden;
  white-space: nowrap;
}

.status-bar.theme-dark {
  background: #1f1f21;
  border-color: #3a3a3a;
  color: #cbd5e1;
}

.status-item {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  cursor: default;
  position: relative;
}

.status-item:hover {
  opacity: 0.7;
}

.status-item.snapped {
  color: #ff9800;
}

.status-item.warning {
  color: #2563eb;
}

.status-hints {
  flex: 1;
  min-width: 0;
  display: flex;
  align-items: center;
  gap: 12px;
  overflow-x: auto;
  overflow-y: hidden;
  scrollbar-width: none;
}

.status-hints::-webkit-scrollbar {
  display: none;
}

.hint-chip {
  flex-shrink: 0;
  white-space: nowrap;
  color: #94a3b8;
  padding: 0 2px;
  border-radius: 3px;
}

.hint-chip.active {
  color: #2563eb;
  font-weight: 600;
}

.status-bar.theme-dark .hint-chip.active {
  color: #93c5fd;
}
</style>
