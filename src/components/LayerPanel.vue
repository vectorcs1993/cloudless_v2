<template>
  <div class="layer-panel" :class="{ 'theme-dark': dark }">
    <div class="layer-head">
      <span class="title">Слои</span>
      <q-btn dense flat icon="add" title="Добавить слой" @click="$emit('add')" />
    </div>

    <div class="layer-list">
      <div v-for="layer in layers" :key="layer.id" class="layer-row" :class="{ active: layer.id === activeLayerId }"
        @click="$emit('select', layer.id)">
        <q-icon :name="layer.visible ? 'visibility' : 'visibility_off'" size="16px" :color="layer.visible ? 'primary' : 'grey'" class="clickable"
          title="Показать/скрыть" @click.stop="$emit('toggle-visible', layer.id)" />
        <q-icon :name="layer.locked ? 'lock' : 'lock_open'" size="16px" :color="layer.locked ? 'negative' : 'positive'" class="clickable"
          title="Заблокировать" @click.stop="$emit('toggle-lock', layer.id)" />
        <span class="layer-name">{{ layer.name }}</span>
        <span class="layer-count">{{ layer.elements.length }}</span>
        <q-icon name="delete" size="15px" color="negative" class="clickable" title="Удалить слой" @click.stop="$emit('remove', layer.id)" />
      </div>
    </div>

    <div v-if="activeLayer" class="layer-rename">
      <q-input :dark="dark" dense outlined label="Имя активного слоя" :model-value="activeLayer.name"
        @update:model-value="(v) => $emit('rename', activeLayer.id, v)" />
    </div>
  </div>
</template>

<script setup>
import { computed } from 'vue';

const props = defineProps({
  layers: { type: Array, default: () => [] },
  activeLayerId: { type: String, default: '' },
  dark: { type: Boolean, default: false },
});

defineEmits(['select', 'toggle-visible', 'toggle-lock', 'add', 'remove', 'rename']);

const activeLayer = computed(() => props.layers.find((l) => l.id === props.activeLayerId) || null);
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
  justify-content: space-between;
  padding: 6px 8px;
  border-bottom: 1px solid rgba(148, 163, 184, 0.25);
  flex-shrink: 0;
}

.title {
  font-size: 12px;
  font-weight: 700;
  text-transform: uppercase;
  letter-spacing: 0.06em;
  color: #64748b;
}

.theme-dark .title {
  color: #94a3b8;
}

.layer-list {
  flex: 1;
  min-height: 0;
  overflow-y: auto;
  padding: 4px;
}

.layer-row {
  display: flex;
  align-items: center;
  gap: 5px;
  padding: 4px 6px;
  border-radius: 6px;
  cursor: pointer;
  font-size: 12px;
}

.layer-row:hover {
  background: rgba(37, 99, 235, 0.08);
}

.layer-row.active {
  background: rgba(37, 99, 235, 0.15);
  font-weight: 600;
}

.layer-name {
  flex: 1;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.layer-count {
  font-size: 10px;
  color: #94a3b8;
  background: rgba(148, 163, 184, 0.18);
  border-radius: 9px;
  padding: 0 6px;
}

.clickable {
  cursor: pointer;
}

.layer-rename {
  padding: 6px;
  border-top: 1px solid rgba(148, 163, 184, 0.25);
  flex-shrink: 0;
}
</style>
