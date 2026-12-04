<template>
  <div class="component-palette" :class="{ 'theme-dark': dark }">
    <q-tabs v-model="paletteMode" dense align="left" no-caps :dark="dark" class="palette-tabs" active-color="primary" indicator-color="primary">
      <q-tab name="symbols" label="УГО" />
      <q-tab name="devices" label="Аппараты" />
    </q-tabs>
    <div class="palette-head">
      <PanelButton icon="add" :label="paletteMode === 'symbols' ? 'Создать УГО' : 'Создать аппарат'" :title="getPaletteTooltip('create')"
        @click="onCreateClick" />
      <PanelInput :dark="dark" :label="paletteMode === 'symbols' ? 'Поиск' : 'Поиск'" clearable v-model="search" class="search-input"
        :title="getPaletteTooltip('search')">
        <template #prepend>
          <q-icon name="search" size="16px" />
        </template>
      </PanelInput>

    </div>

    <div class="category-filter">
      <q-btn v-for="c in categories" :key="c.id" dense flat no-caps size="sm" :color="activeCat === c.id ? 'primary' : undefined"
        :class="{ 'cat-active': activeCat === c.id }" @click="activeCat = c.id">
        {{ c.name }}
      </q-btn>
    </div>

    <div v-if="paletteMode === 'symbols'" class="palette-grid">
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

    <div v-else class="palette-grid">
      <div v-for="item in filteredDevices" :key="item.templateId" class="palette-item device" :class="{ custom: !item.isBuiltin }" :title="item.name"
        draggable="true" @dragstart="onDragDevice($event, item.templateId)" @dblclick="$emit('place-device', item.templateId)">
        <div class="item-actions">
          <button class="action-btn edit" title="Редактировать шаблон" @click.stop="$emit('edit-device-template', item.templateId)">
            ✎
          </button>
          <button v-if="!item.isBuiltin" class="action-btn delete" title="Удалить шаблон"
            @click.stop="$emit('delete-device-template', item.templateId)">
            ×
          </button>
        </div>
        <div class="item-preview" v-html="item.preview"></div>
        <span class="item-name">{{ item.name }}</span>
        <span class="item-parts">{{ item.parts.length }} частей</span>
      </div>
    </div>

    <div v-if="!hasVisibleItems" class="empty-hint">Ничего не найдено</div>

    <div class="palette-help" :title="getPaletteTooltip('help')">
      <template v-if="paletteMode === 'symbols'">
        <b>Двойной клик</b> — разместить компонент.<br>
        <b>Провод:</b> клик по холсту/терминалу — начало, второй клик — конец.<br>
        <b>Тяните сегмент провода</b> — сдвиг по X или Y без лишних точек.
      </template>
      <template v-else>
        <b>Двойной клик</b> — создать аппарат и разместить его катушку.<br>
        <b>Добавить часть</b> — выделите часть аппарата и используйте панель свойств.<br>
        Все части аппарата получают общее БЦО автоматически.
      </template>
    </div>
  </div>
</template>

<script setup>
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue';
import { getAllDefinitions, getDefinition, getPreviewSVG, CATEGORIES } from '../pages/ComponentLibrary.js';
import {
  getAllDeviceTemplates,
  getDefaultDevicePart,
  subscribeDeviceTemplates,
  DEVICE_CATEGORIES,
} from '../pages/DeviceLibrary.js';
import { getPaletteTooltip } from './Tooltips';
import PanelButton from './PanelButton.vue';
import PanelInput from './PanelInput.vue';

const props = defineProps({
  dark: { type: Boolean, default: false },
  version: { type: Number, default: 0 },
});

const emit = defineEmits(['place', 'edit', 'delete', 'create', 'place-device',
  'create-device-template', 'edit-device-template', 'delete-device-template']);

const search = ref('');
const activeCat = ref('all');
const paletteMode = ref('symbols');
const deviceVersion = ref(0);

let unsubscribeDevices = null;
onMounted(() => {
  unsubscribeDevices = subscribeDeviceTemplates(() => {
    deviceVersion.value += 1;
  });
});
onBeforeUnmount(() => {
  if (unsubscribeDevices) unsubscribeDevices();
});

const categories = computed(() => (
  paletteMode.value === 'symbols' ? CATEGORIES : DEVICE_CATEGORIES
));

watch(paletteMode, () => {
  activeCat.value = 'all';
});

const items = computed(() => {
  void props.version;
  return getAllDefinitions()
    // Узел (junction) больше не размещается вручную — создаётся автоматически
    .filter((def) => def.type !== 'junction')
    .map((def) => ({
      type: def.type,
      name: def.name,
      cat: def.cat || 'basic',
      isCustom: !!def.isCustom,
      overridden: !!def.hasOverride,
      preview: getPreviewSVG(def.type),
    }));
});

const filteredItems = computed(() => {
  const q = (search.value || '').trim().toLowerCase();
  return items.value.filter((item) => {
    if (activeCat.value === 'custom' && !item.isCustom) return false;
    if (activeCat.value !== 'all' && activeCat.value !== 'custom' && item.cat !== activeCat.value) return false;
    if (q && !item.name.toLowerCase().includes(q)) return false;
    return true;
  });
});

const deviceItems = computed(() => {
  void props.version;
  void deviceVersion.value;
  return getAllDeviceTemplates().map((template) => {
    const part = getDefaultDevicePart(template);
    const def = part ? getDefinition(part.ugoCode) : null;
    return {
      templateId: template.templateId,
      name: template.name,
      cat: template.category || 'power',
      isBuiltin: template.isBuiltin === true,
      parts: template.parts || [],
      preview: def ? getPreviewSVG(def.type) : '',
    };
  });
});

const filteredDevices = computed(() => {
  const q = (search.value || '').trim().toLowerCase();
  return deviceItems.value.filter((item) => {
    if (activeCat.value === 'custom' && item.isBuiltin) return false;
    if (activeCat.value !== 'all' && activeCat.value !== 'custom' && item.cat !== activeCat.value) return false;
    if (q && !item.name.toLowerCase().includes(q)) return false;
    return true;
  });
});

const hasVisibleItems = computed(() => (
  paletteMode.value === 'symbols' ? filteredItems.value.length > 0 : filteredDevices.value.length > 0
));

function onCreateClick() {
  if (paletteMode.value === 'symbols') emit('create');
  else emit('create-device-template');
}

function onDragStart(event, type) {
  event.dataTransfer.setData('text/plain', type);
  event.dataTransfer.effectAllowed = 'copy';
}

function onDragDevice(event, templateId) {
  event.dataTransfer.setData('text/plain', `device:${templateId}`);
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

.palette-tabs {
  flex-shrink: 0;
  border-bottom: 1px solid rgba(148, 163, 184, 0.25);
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

.item-parts {
  font-size: 8.5px;
  color: #94a3b8;
  line-height: 1;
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
