<template>
  <div class="toolbar-panel" :class="{ 'theme-dark': dark }">
    <div class="toolbar-row">
      <q-btn-group flat class="tool-group">
        <q-btn v-for="t in tools" :key="t.value" dense flat :icon="t.icon" :title="`${t.label} (${t.key})`"
          :color="tool === t.value ? 'primary' : undefined" @click="$emit('tool', t.value)" />
      </q-btn-group>

      <q-separator vertical inset />

      <q-btn dense flat icon="undo" title="Отменить (Ctrl+Z)" :disable="!canUndo" @click="$emit('undo')" />
      <q-btn dense flat icon="redo" title="Повторить (Ctrl+Shift+Z)" :disable="!canRedo" @click="$emit('redo')" />
      <q-btn dense flat icon="rotate_right" title="Повернуть на 90° (R)" :disable="!selectionCount" @click="$emit('rotate')" />
      <q-btn dense flat icon="content_copy" title="Дублировать (Ctrl+D)" :disable="!selectionCount" @click="$emit('duplicate')" />
      <q-btn dense flat icon="delete" color="negative" title="Удалить (Delete)" :disable="!selectionCount" @click="$emit('delete')" />

      <q-separator vertical inset />

      <div class="style-controls">
        <span class="ctrl-label">Обводка</span>
        <q-input :dark="dark" dense outlined type="color" class="color-input" :model-value="stroke"
          @update:model-value="(v) => $emit('update:stroke', v)" />
        <q-input :dark="dark" dense outlined type="number" class="num-input" :model-value="strokeWidth" min="0.5" step="0.5"
          @update:model-value="(v) => $emit('update:strokeWidth', Number(v))" />
        <span class="ctrl-label">Заливка</span>
        <q-input :dark="dark" dense outlined type="color" class="color-input" :model-value="fill === 'none' ? '#ffffff' : fill"
          @update:model-value="(v) => $emit('update:fill', v)" />
        <q-btn dense flat icon="format_color_reset" title="Без заливки" :color="fill === 'none' ? 'primary' : undefined"
          @click="$emit('update:fill', 'none')" />
      </div>

      <q-space />

      <q-btn dense flat icon="zoom_in" title="Приблизить" @click="$emit('zoom-in')" />
      <span class="zoom-label">{{ zoom }}%</span>
      <q-btn dense flat icon="zoom_out" title="Отдалить" @click="$emit('zoom-out')" />
      <q-btn dense flat icon="fit_screen" title="Вписать всё" @click="$emit('zoom-fit')" />

      <q-separator vertical inset />

      <q-btn dense flat icon="grid_on" title="Сетка" :color="showGrid ? 'primary' : undefined" @click="$emit('toggle-grid')" />
      <q-btn dense flat icon="control_point" title="Привязка" :color="snapEnabled ? 'primary' : undefined" @click="$emit('toggle-snap')" />
      <q-btn dense flat icon="tune" title="Сетка и шаг привязки" @click="$emit('settings')" />
      <q-btn dense flat :icon="dark ? 'light_mode' : 'dark_mode'" title="Тема" @click="$emit('toggle-dark')" />
    </div>

    <div class="toolbar-row secondary">
      <template v-if="selectionCount > 1">
        <span class="ctrl-label">Выравнивание</span>
        <q-btn dense flat icon="align_horizontal_left" title="По левому краю" @click="$emit('align', 'left')" />
        <q-btn dense flat icon="align_horizontal_center" title="По центру" @click="$emit('align', 'center')" />
        <q-btn dense flat icon="align_horizontal_right" title="По правому краю" @click="$emit('align', 'right')" />
        <q-btn dense flat icon="align_vertical_top" title="По верху" @click="$emit('align', 'top')" />
        <q-btn dense flat icon="align_vertical_center" title="По середине" @click="$emit('align', 'middle')" />
        <q-btn dense flat icon="align_vertical_bottom" title="По низу" @click="$emit('align', 'bottom')" />
        <q-separator vertical inset />
        <q-btn dense flat icon="horizontal_distribute" title="Распределить по горизонтали" @click="$emit('distribute', 'h')" />
        <q-btn dense flat icon="vertical_distribute" title="Распределить по вертикали" @click="$emit('distribute', 'v')" />
        <q-separator vertical inset />
        <q-btn dense flat icon="workspaces" title="Группировать (Ctrl+G)" @click="$emit('group')" />
        <q-btn dense flat icon="call_split" title="Разгруппировать (Ctrl+Shift+G)" @click="$emit('ungroup')" />
        <q-separator vertical inset />
      </template>

      <q-btn dense flat icon="note_add" label="Новая" title="Новая схема" @click="$emit('new')" />
      <q-btn dense flat icon="save" label="Сохранить" title="Сохранить (Ctrl+S)" @click="$emit('save')" />
      <q-btn dense flat icon="upload_file" label="Открыть" title="Импорт JSON" @click="$emit('import')" />
      <q-btn-dropdown dense flat icon="download" label="Экспорт">
        <q-list dense>
          <q-item clickable v-close-popup @click="$emit('export-json')">
            <q-item-section>JSON (проект)</q-item-section>
          </q-item>
          <q-item clickable v-close-popup @click="$emit('export-svg')">
            <q-item-section>SVG</q-item-section>
          </q-item>
          <q-item clickable v-close-popup @click="$emit('export-png')">
            <q-item-section>PNG</q-item-section>
          </q-item>
        </q-list>
      </q-btn-dropdown>

      <q-space />
      <span class="hint-text">Компонент: двойной клик в палитре, затем клик на холсте. Провод: клик — начало, второй клик — конец; тяните сегмент по
        X/Y.</span>
    </div>
  </div>
</template>

<script setup>
defineProps({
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
});

defineEmits([
  'tool', 'update:stroke', 'update:strokeWidth', 'update:fill',
  'undo', 'redo', 'rotate', 'duplicate', 'delete',
  'zoom-in', 'zoom-out', 'zoom-fit',
  'toggle-grid', 'toggle-snap', 'toggle-dark', 'settings',
  'align', 'distribute', 'group', 'ungroup',
  'new', 'save', 'import', 'export-json', 'export-svg', 'export-png',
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

.toolbar-row.secondary {
  border-top: 1px solid rgba(148, 163, 184, 0.25);
  min-height: 36px;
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

.hint-text {
  font-size: 11px;
  color: #94a3b8;
}
</style>
