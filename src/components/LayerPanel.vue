<template>
  <div class="layer-panel" :class="{ 'theme-dark': dark }">
    <div class="layer-head">
      <span class="title">Диспетчер элементов</span>
      <q-btn dense flat icon="add" :title="getLayerTooltip('addLayer')" @click="$emit('add')" />
      <q-btn dense flat icon="unfold_more" :title="getLayerTooltip('expandAll')" @click="expandAll" />
      <q-btn dense flat icon="unfold_less" :title="getLayerTooltip('collapseAll')" @click="collapseAll" />
    </div>

    <div class="search-row">
      <PanelInput :dark="dark" clearable v-model="search" label="Поиск" :title="getLayerTooltip('search')">
        <template #prepend><q-icon name="search" size="15px" /></template>
      </PanelInput>
    </div>

    <div class="tree-wrap" ref="treeWrapRef" @mousedown="onTreeMouseDown" @mouseup="onTreeMouseUp">
      <q-tree :dark="dark" :nodes="treeNodes" node-key="id" label-key="label" children-key="children" v-model:expanded="expanded"
        :selected="treeSelected" @update:selected="onTreeSelectionChange" no-connectors>
        <template #default-header="prop">
          <div class="tree-row" :class="{
            'is-layer': prop.node.isLayer,
            'is-group': prop.node.isGroup,
            active: prop.node.isLayer && prop.node.layerId === activeLayerId,
            'is-component': prop.node.isElement && !prop.node.isLayer && !prop.node.isGroup,
            'selected': prop.node.shapeId && (props.selectedComponentIds || []).includes(prop.node.shapeId),
          }">
            <q-icon :name="prop.node.icon" size="15px" :color="prop.node.iconColor || undefined" />
            <span class="node-label">{{ prop.node.label }}</span>
            <span v-if="prop.node.caption" class="node-caption">{{ prop.node.caption }}</span>
            <q-space />

            <template v-if="prop.node.isLayer">
              <q-icon :name="prop.node.layerVisible ? 'visibility' : 'visibility_off'" size="15px" class="act"
                :color="prop.node.layerVisible ? undefined : 'grey'" :title="getLayerTooltip('toggleLayerVisible')"
                @click.stop="$emit('toggle-visible', prop.node.layerId)" />
              <q-icon :name="prop.node.layerLocked ? 'lock' : 'lock_open'" size="15px" class="act"
                :color="prop.node.layerLocked ? 'negative' : 'positive'" :title="getLayerTooltip('toggleLayerLocked')"
                @click.stop="$emit('toggle-lock', prop.node.layerId)" />
              <q-icon name="delete" size="15px" class="act" color="negative" :title="getLayerTooltip('removeLayer')"
                @click.stop="$emit('remove', prop.node.layerId)" />
            </template>

            <template v-else-if="prop.node.shapeId">
              <q-icon :name="prop.node.shapeVisible ? 'visibility' : 'visibility_off'" size="14px" class="act"
                :color="prop.node.shapeVisible ? undefined : 'grey'" :title="getLayerTooltip('toggleElementVisible')"
                @click.stop="$emit('toggle-element-visible', prop.node.shapeId)" />
              <q-icon :name="prop.node.shapeLocked ? 'lock' : 'lock_open'" size="14px" class="act"
                :color="prop.node.shapeLocked ? 'negative' : 'positive'" :title="getLayerTooltip('toggleElementLocked')"
                @click.stop="$emit('toggle-element-lock', prop.node.shapeId)" />
              <q-icon name="delete" size="14px" class="act" color="negative" :title="getLayerTooltip('deleteElement')"
                @click.stop="$emit('delete-element', prop.node.shapeId)" />
            </template>
          </div>
        </template>
      </q-tree>

      <div v-if="!hasAnyElements" class="empty-hint">
        Схема пуста. Разместите компонент или нарисуйте фигуру.
      </div>
    </div>

    <div v-if="activeLayer" class="layer-rename">
      <PanelInput :dark="dark" label="Имя активного слоя" :model-value="activeLayer.name"
        @update:model-value="(v) => $emit('rename', activeLayer.id, v)" />
    </div>
  </div>
</template>

<script setup>
import { computed, ref, watch } from 'vue';
import { getDefinition } from '../pages/ComponentLibrary.js';
import { SHAPE_TYPES } from '../pages/ShapeLibrary.js';
import { getLayerTooltip } from './Tooltips';
import PanelInput from './PanelInput.vue';

const props = defineProps({
  layers: { type: Array, default: () => [] },
  groups: { type: Array, default: () => [] },
  activeLayerId: { type: String, default: '' },
  selectedIds: { type: Array, default: () => [] },
  selectedComponentIds: { type: Array, default: () => [] },
  dark: { type: Boolean, default: false },
});

const emit = defineEmits([
  'select-layer', 'toggle-visible', 'toggle-lock', 'add', 'remove', 'rename',
  'select-element', 'select-group', 'delete-element', 'toggle-element-visible', 'toggle-element-lock',
  'update:selected-component-ids', 'select-components',
]);

const search = ref('');
const expanded = ref([]);
const treeWrapRef = ref(null);
let lastModifierState = { ctrl: false, shift: false };

function onTreeMouseDown(e) {
  lastModifierState.ctrl = e.ctrlKey || e.metaKey;
  lastModifierState.shift = e.shiftKey;
}

function onTreeMouseUp() {
  lastModifierState.ctrl = false;
  lastModifierState.shift = false;
}

const ICONS = {
  line: 'show_chart',
  rectangle: 'crop_square',
  circle: 'circle',
  ellipse: 'radio_button_unchecked',
  text: 'title',
  polyline: 'polyline',
  freehand: 'gesture',
  component: 'electrical_services',
  wire: 'cable',
};

function shapeLabel(shape) {
  if (shape.type === 'component') {
    const def = getDefinition(shape.componentType);
    const name = def?.name || shape.componentType || 'Компонент';
    const label = shape.label ? `${shape.label} — ` : '';
    return `${label}${name}`;
  }
  if (shape.type === 'wire') return `Провод #${shape.id}`;
  if (shape.type === 'text') return `Текст: ${String(shape.text || '').slice(0, 22)}`;
  const name = shape.name || SHAPE_TYPES[shape.type] || shape.type;
  return `${name} #${shape.id}`;
}

function elementNode(shape, layer) {
  return {
    id: `shape:${shape.id}`,
    label: shapeLabel(shape),
    icon: ICONS[shape.type] || 'category',
    shapeId: shape.id,
    shapeVisible: shape.visible !== false,
    shapeLocked: shape.locked === true || layer.locked === true,
    isElement: true,
  };
}

const treeNodes = computed(() => {
  const query = search.value.trim().toLowerCase();

  const layerNodes = props.layers.map((layer) => {
    let children = layer.elements.map((shape) => elementNode(shape, layer));
    if (query) {
      children = children.filter((node) => node.label.toLowerCase().includes(query));
    }
    return {
      id: `layer:${layer.id}`,
      label: layer.name,
      icon: layer.visible ? (layer.locked ? 'lock' : 'folder') : 'visibility_off',
      iconColor: layer.visible ? undefined : 'grey',
      caption: `${layer.elements.length}`,
      layerId: layer.id,
      layerVisible: layer.visible,
      layerLocked: layer.locked,
      isLayer: true,
      children,
    };
  }).filter((node) => {
    if (!query) return true;
    return node.label.toLowerCase().includes(query) || node.children.length > 0;
  });

  if (!props.groups.length) return layerNodes;

  const allShapes = props.layers.flatMap((l) => l.elements);
  const groupNodes = props.groups.map((group) => ({
    id: `group:${group.id}`,
    label: group.name || 'Группа',
    icon: 'workspaces',
    iconColor: 'primary',
    caption: `${group.memberIds.length}`,
    groupId: group.id,
    isGroup: true,
    children: group.memberIds
      .map((id) => allShapes.find((s) => s.id === id))
      .filter(Boolean)
      .map((shape) => {
        const layer = props.layers.find((l) => l.elements.some((e) => e.id === shape.id));
        return elementNode(shape, layer || { locked: false });
      }),
  }));

  return [
    ...layerNodes,
    {
      id: 'groups-root',
      label: 'Группы',
      icon: 'account_tree',
      caption: `${props.groups.length}`,
      isGroupRoot: true,
      children: groupNodes,
    },
  ];
});

const hasAnyElements = computed(() => props.layers.some((l) => l.elements.length > 0));

const activeLayer = computed(() => props.layers.find((l) => l.id === props.activeLayerId) || null);

// Flat list всех component shape IDs (для range selection)
const flatComponentIds = computed(() => {
  const ids = [];
  for (const layer of props.layers) {
    for (const shape of layer.elements) {
      if (shape.type === 'component') ids.push(shape.id);
    }
  }
  return ids;
});

const lastSelectedCompIndex = ref(-1);

const treeSelected = computed({
  get: () => {
    // Для multi-select: возвращаем все выбранные component nodes
    const selected = [];
    for (const id of (props.selectedComponentIds || [])) {
      selected.push(`shape:${id}`);
    }
    // Также добавляем из selectedIds (если selectedComponentIds пуст)
    if (!selected.length) {
      for (const id of (props.selectedIds || [])) {
        selected.push(`shape:${id}`);
      }
    }
    return selected.length ? selected : null;
  },
  set: (value) => {
    // При установке из q-tree (клик) — обрабатываем multi-select
    const ids = Array.isArray(value) ? value : (value ? [value] : []);
    handleTreeSelection(ids);
  },
});

function handleTreeSelection(selectedKeys) {
  // selectedKeys — массив ключей выбранных узлов
  const shapeKeys = selectedKeys.filter((k) => k && k.startsWith('shape:'));
  const shapeIds = shapeKeys.map((k) => Number(k.slice(6)));

  // Обновляем selectedComponentIds
  emit('update:selected-component-ids', shapeIds);

  // Emit select-components для каждого выбранного компонента
  for (const id of shapeIds) {
    emit('select-components', [id]);
  }
}

function onTreeSelectionChange(selectedKeys) {
  // Quasar emit-ит @update:selected при изменении выделения
  // Используем lastModifierState для определения режима multi-select
  if (!selectedKeys) {
    emit('update:selected-component-ids', []);
    return;
  }

  const keys = Array.isArray(selectedKeys) ? selectedKeys : [selectedKeys];
  const shapeKeys = keys.filter((k) => k && k.startsWith('shape:'));
  const shapeIds = shapeKeys.map((k) => Number(k.slice(6)));

  // Определяем, какие компоненты были кликнуты (новые в selection)
  const prevIds = new Set(props.selectedComponentIds || []);
  const clickedIds = shapeIds.filter((id) => !prevIds.has(id));

  if (!clickedIds.length) return;

  const ctrl = lastModifierState.ctrl;
  const shift = lastModifierState.shift;
  const clickedId = clickedIds[0];
  const clickedIndex = flatComponentIds.value.indexOf(clickedId);

  let newSelection;

  if (shift && lastSelectedCompIndex.value >= 0) {
    // Range selection (Shift+click)
    const start = Math.min(lastSelectedCompIndex.value, clickedIndex);
    const end = Math.max(lastSelectedCompIndex.value, clickedIndex);
    newSelection = flatComponentIds.value.slice(start, end + 1);
  } else if (ctrl) {
    // Toggle selection (Ctrl+click)
    newSelection = new Set(props.selectedComponentIds || []);
    if (newSelection.has(clickedId)) {
      newSelection.delete(clickedId);
    } else {
      newSelection.add(clickedId);
    }
    newSelection = Array.from(newSelection);
  } else {
    // Single select (click)
    newSelection = [clickedId];
  }

  lastSelectedCompIndex.value = clickedIndex >= 0 ? clickedIndex : -1;
  emit('update:selected-component-ids', newSelection);
}

watch(
  () => props.layers.map((l) => l.id).join('|'),
  () => {
    const layerIds = props.layers.map((l) => `layer:${l.id}`);
    const set = new Set(expanded.value);
    let changed = false;
    for (const id of layerIds) {
      if (!set.has(id)) {
        set.add(id);
        changed = true;
      }
    }
    if (props.groups.length && !set.has('groups-root')) {
      set.add('groups-root');
      changed = true;
    }
    if (changed) expanded.value = Array.from(set);
  },
  { immediate: true }
);

function onSelected(value) {
  if (!value) return;
  const key = String(value);
  if (key.startsWith('shape:')) {
    emit('select-element', Number(key.slice(6)));
  } else if (key.startsWith('layer:')) {
    emit('select-layer', key.slice(6));
  } else if (key.startsWith('group:')) {
    emit('select-group', key.slice(6));
  }
}

function expandAll() {
  const ids = [];
  const walk = (nodes) => {
    for (const node of nodes) {
      if (node.children?.length) ids.push(node.id);
      if (node.children?.length) walk(node.children);
    }
  };
  walk(treeNodes.value);
  expanded.value = ids;
}

function collapseAll() {
  expanded.value = [];
}
</script>

<style scoped>
.layer-panel {
  display: flex;
  flex-direction: column;
  height: 100%;
  min-height: 0;
  background: #ffffff;
  color: #0f172a;
}

.layer-panel.theme-dark {
  background: #252526;
  color: #e5e7eb;
}

.layer-head {
  display: flex;
  align-items: center;
  gap: 2px;
  padding: 4px 6px;
  border-bottom: 1px solid rgba(148, 163, 184, 0.25);
  flex-shrink: 0;
}

.title {
  flex: 1;
  font-size: 11px;
  font-weight: 700;
  text-transform: uppercase;
  letter-spacing: 0.05em;
  color: #64748b;
  white-space: nowrap;
}

.theme-dark .title {
  color: #94a3b8;
}

.search-row {
  padding: 5px 6px;
  border-bottom: 1px solid rgba(148, 163, 184, 0.18);
  flex-shrink: 0;
}

.tree-wrap {
  flex: 1;
  min-height: 0;
  overflow-y: auto;
  padding: 4px 4px 8px;
}

.tree-row {
  display: flex;
  align-items: center;
  gap: 4px;
  width: 100%;
  min-width: 0;
  font-size: 12px;
  padding: 1px 2px;
  border-radius: 5px;
}

.tree-row:hover {
  background: rgba(37, 99, 235, 0.08);
}

.tree-row.is-layer {
  font-weight: 600;
}

.tree-row.is-group {
  font-weight: 600;
  color: #7c3aed;
}

.theme-dark .tree-row.is-group {
  color: #c4b5fd;
}

.tree-row.active {
  background: rgba(37, 99, 235, 0.15);
}

.tree-row.is-component.selected {
  background: rgba(37, 99, 235, 0.2);
  outline: 1px solid rgba(37, 99, 235, 0.4);
}

.node-label {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.node-caption {
  font-size: 9.5px;
  color: #94a3b8;
  background: rgba(148, 163, 184, 0.18);
  border-radius: 8px;
  padding: 0 5px;
  flex-shrink: 0;
}

.act {
  cursor: pointer;
  flex-shrink: 0;
  opacity: 0.85;
}

.act:hover {
  opacity: 1;
}

.empty-hint {
  padding: 18px 10px;
  text-align: center;
  font-size: 11px;
  color: #94a3b8;
  line-height: 1.5;
}

.layer-rename {
  padding: 6px;
  border-top: 1px solid rgba(148, 163, 184, 0.25);
  flex-shrink: 0;
}
</style>
