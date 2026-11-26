<template>
  <div class="component-palette" :class="{ 'theme-dark': dark }">
    <div class="palette-head">
      <q-input :dark="dark" dense outlined placeholder="Поиск компонента" clearable v-model="search" class="search-input"
        :title="getPaletteTooltip('search')">
        <template #prepend>
          <q-icon name="search" size="16px" />
        </template>
      </q-input>
      <q-btn dense outline color="primary" icon="add" label="Создать компонент" class="create-btn" :title="getPaletteTooltip('create')"
        @click="$emit('create')" />
    </div>

    <div class="category-filter">
      <q-btn v-for="c in categories" :key="c.id" dense flat no-caps size="sm" :color="activeCat === c.id ? 'primary' : undefined"
        :class="{ 'cat-active': activeCat === c.id }" @click="activeCat = c.id">
        {{ c.name }}
      </q-btn>
    </div>

    <div class="palette-grid">
      <div v-for="item in filteredItems" :key="item.type" class="palette-item" :class="{ overridden: item.overridden, custom: item.isCustom }"
        :title="item.name + (item.isCustom ? ' (свой)' : '')" draggable="true" @dragstart="onDragStart($event, item.type)"
        @dblclick="$emit('place', item.type)">
        <div class="item-actions">
          <button class="action-btn edit" :title="getPaletteTooltip('edit')" @click.stop="$emit('edit', item.type)">
            ✎
          </button>
          <button v-if="item.isCustom" class="action-btn delete" :title="getPaletteTooltip('deleteCustom')" @click.stop="$emit('delete', item.type)">
            ×
          </button>
        </div>
        <div v-if="item.overridden" class="override-badge">✎</div>
        <div class="item-preview" v-html="item.preview"></div>
        <span class="item-name">{{ item.name }}</span>
      </div>
    </div>

    <div v-if="!filteredItems.length" class="empty-hint">Ничего не найдено</div>

    <div class="palette-help" :title="getPaletteTooltip('help')">
      <b>Двойной клик</b> — разместить компонент.<br>
      <b>Провод:</b> клик по холсту/терминалу — начало, второй клик — конец.<br>
      <b>Тяните сегмент провода</b> — сдвиг по X или Y без лишних точек.
    </div>
  </div>
</template>

<script setup>
import { computed, ref } from 'vue';
import { getAllDefinitions, getPreviewSVG, CATEGORIES } from '../pages/ComponentLibrary.js';
import { getPaletteTooltip } from './Tooltips';

const props = defineProps({
  dark: { type: Boolean, default: false },
  version: { type: Number, default: 0 },
});

defineEmits(['place', 'edit', 'delete', 'create']);

const search = ref('');
const activeCat = ref('all');
const categories = CATEGORIES;

const items = computed(() => {
  void props.version;
  return getAllDefinitions().map((def) => ({
    type: def.type,
    name: def.name,
    cat: def.cat || 'basic',
    isCustom: !!def.isCustom,
    overridden: !!def.hasOverride,
    preview: getPreviewSVG(def.type),
  }));
});

const filteredItems = computed(() => {
  const q = search.value.trim().toLowerCase();
  return items.value.filter((item) => {
    if (activeCat.value === 'custom' && !item.isCustom) return false;
    if (activeCat.value !== 'all' && activeCat.value !== 'custom' && item.cat !== activeCat.value) return false;
    if (q && !item.name.toLowerCase().includes(q)) return false;
    return true;
  });
});

function onDragStart(event, type) {
  event.dataTransfer.setData('text/plain', type);
  event.dataTransfer.effectAllowed = 'copy';
}
</script>

<style scoped>
.component-palette {
  display: flex;
  flex-direction: column;
  height: 100%;
  min-height: 0;
  background: #ffffff;
  color: #0f172a;
}

.component-palette.theme-dark {
  background: #252526;
  color: #e5e7eb;
}

.palette-head {
  padding: 6px;
  display: flex;
  flex-direction: column;
  gap: 6px;
  flex-shrink: 0;
}

.create-btn {
  font-size: 11px;
}

.category-filter {
  display: flex;
  flex-wrap: wrap;
  gap: 2px;
  padding: 0 6px 6px;
  border-bottom: 1px solid rgba(148, 163, 184, 0.25);
  flex-shrink: 0;
}

.cat-active {
  background: rgba(37, 99, 235, 0.12);
}

.palette-grid {
  flex: 1;
  min-height: 0;
  overflow-y: auto;
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 5px;
  padding: 6px;
  align-content: start;
}

.palette-item {
  position: relative;
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 2px;
  padding: 5px 2px;
  border: 1px solid #e2e8f0;
  border-radius: 7px;
  cursor: grab;
  background: #ffffff;
  user-select: none;
  transition: 0.12s;
}

.theme-dark .palette-item {
  background: #2d2d30;
  border-color: #3f3f46;
}

.palette-item:hover {
  border-color: #93c5fd;
  background: #eff6ff;
}

.theme-dark .palette-item:hover {
  background: #1e3a5f;
  border-color: #60a5fa;
}

.palette-item.overridden {
  border-color: #fcd34d;
}

.palette-item.custom {
  border-color: #a5b4fc;
}

.item-preview {
  width: 100%;
  height: 38px;
  display: flex;
  align-items: center;
  justify-content: center;
}

.item-preview :deep(svg) {
  width: 100%;
  height: 100%;
  fill: none;
  stroke: #0f172a;
  stroke-width: 2;
  stroke-linecap: round;
  stroke-linejoin: round;
}

.theme-dark .item-preview :deep(svg) {
  stroke: #e2e8f0;
}

.theme-dark .item-preview :deep(.sym-fill),
.theme-dark .item-preview :deep(.fill-dark) {
  fill: #e2e8f0;
  stroke: #e2e8f0;
}

.theme-dark .item-preview :deep(.txt) {
  fill: #e2e8f0;
}

.item-name {
  font-size: 9px;
  line-height: 1.15;
  text-align: center;
  color: #475569;
  padding: 0 2px;
}

.theme-dark .item-name {
  color: #cbd5e1;
}

.item-actions {
  position: absolute;
  top: 2px;
  right: 2px;
  display: none;
  gap: 2px;
  z-index: 2;
}

.palette-item:hover .item-actions {
  display: flex;
}

.action-btn {
  width: 17px;
  height: 17px;
  border-radius: 50%;
  font-size: 11px;
  line-height: 1;
  cursor: pointer;
  padding: 0;
  display: flex;
  align-items: center;
  justify-content: center;
  background: #ffffff;
}

.action-btn.edit {
  border: 1px solid #bfdbfe;
  color: #1d4ed8;
}

.action-btn.delete {
  border: 1px solid #fecaca;
  color: #b91c1c;
}

.override-badge {
  position: absolute;
  top: 3px;
  left: 3px;
  font-size: 9px;
  color: #b45309;
  background: #fde68a;
  border-radius: 3px;
  padding: 0 3px;
  font-weight: 700;
  pointer-events: none;
}

.empty-hint {
  padding: 16px;
  text-align: center;
  font-size: 12px;
  color: #94a3b8;
}

.palette-help {
  flex-shrink: 0;
  padding: 6px 8px 10px;
  font-size: 10.5px;
  line-height: 1.6;
  color: #64748b;
  border-top: 1px solid rgba(148, 163, 184, 0.25);
}

.theme-dark .palette-help {
  color: #94a3b8;
}
</style>
