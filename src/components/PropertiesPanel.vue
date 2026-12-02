<template>
  <div class="properties-panel" :class="{ 'theme-dark': dark }">
    <div class="props-head">
      <span class="title">Свойства</span>
      <q-btn v-if="shape" dense flat icon="delete" color="negative" :title="getPropsTooltip('delete')" @click="$emit('delete')" />
    </div>

    <div v-if="!shape" class="empty">
      <q-icon name="touch_app" size="28px" />
      <div class="q-mt-sm">
        {{ selectionCount > 1 ? `Выбрано фигур: ${selectionCount}` : 'Ничего не выбрано' }}
      </div>
      <div v-if="selectionCount > 1" class="text-caption">
        Доступны выравнивание, группировка и удаление.
      </div>
    </div>

    <div v-else class="props-body">
      <div class="type-title">
        {{ typeName }}
        <span class="type-id">#{{ shape.id }}</span>
      </div>

      <!-- Компонент -->
      <template v-if="shape.type === 'component'">
        <template v-if="device">
          <div class="info-tag device-tag">
            {{ device.bco }}
            <span class="device-name">{{ device.name || deviceTemplate?.name }}</span>
          </div>
          <q-input :dark="dark" dense outlined label="БЦО аппарата" :model-value="device.bco" @change="(v) => $emit('update-device', { bco: v })" />
          <q-input :dark="dark" dense outlined label="Наименование аппарата" :model-value="device.name"
            @change="(v) => $emit('update-device', { name: v })" />
          <div class="muted">
            Часть: <b>{{ partName }}</b><br>
            Выводы: {{ activePins.join(', ') || 'все' }}<br>
            Экземпляров аппарата: {{ deviceInstances.length }}
          </div>
          <div class="quick-row">
            <q-btn dense outline color="primary" icon="add" label="Добавить часть" class="full-btn" @click="$emit('add-part')" />
          </div>
          <q-btn dense outline color="secondary" icon="select_all" label="Выделить все части" class="full-btn"
            @click="$emit('select-device-parts')" />
          <q-btn outline color="negative" icon="delete" label="Удалить аппарат" class="full-btn" @click="$emit('delete-device')" />
        </template>
        <template v-else>
          <div class="info-tag">
            {{ def?.name || shape.componentType }}
            <span v-if="def?.isCustom" class="badge">свой</span>
            <span v-if="def?.hasOverride" class="badge warn">изменён</span>
          </div>
          <q-input :dark="dark" dense outlined label="Обозначение" :model-value="shape.label" @update:model-value="(v) => upd('label', v)" />
        </template>
        <q-input :dark="dark" dense outlined label="Номинал" :model-value="shape.value" @update:model-value="(v) => upd('value', v)" />
        <div class="row-block">
          <span class="label">Поворот</span>
          <div class="quick-row">
            <q-btn v-for="deg in [0, 90, 180, 270]" :key="deg" dense outline size="sm" :label="`${deg}°`"
              :color="Math.round(shape.rotation) === deg ? 'primary' : undefined" :title="getPropsTooltip(`rotation${deg}`)"
              @click="upd('rotation', deg)" />
            <q-btn dense outline size="sm" icon="rotate_right" @click="upd('rotation', shape.rotation + 90)" />
          </div>
        </div>
        <q-toggle v-if="shape.componentType === 'switch'" :dark="dark" :model-value="shape.closed" label="Замкнут"
          @update:model-value="(v) => upd('closed', v)" />
        <q-toggle :dark="dark" :model-value="shape.labelVisible !== false" label="Показывать подпись"
          @update:model-value="(v) => upd('labelVisible', v)" />
        <q-btn outline color="primary" icon="edit" label="Редактировать символ" class="full-btn" :title="getPropsTooltip('edit')"
          @click="$emit('edit-symbol', shape.componentType)" />
        <div class="muted" :title="getPropsTooltip('componentHint')">
          Терминалов: {{ def?.pins?.length || def?.terminals?.length || 0 }}. Соединяйте кликом по терминалам.
        </div>
      </template>

      <!-- Провод -->
      <template v-else-if="shape.type === 'wire'">
        <div class="info-tag">Провод</div>
        <div class="grid2">
          <q-input :dark="dark" dense outlined label="Номер" :model-value="shape.number" @update:model-value="(v) => upd('number', v)" />
          <q-input :dark="dark" dense outlined label="Префикс (L1, L2…)" :model-value="shape.numberPrefix"
            @update:model-value="(v) => upd('numberPrefix', v)" />
        </div>
        <q-toggle :dark="dark" :model-value="shape.numberLocked" label="Блокировка номера" @update:model-value="() => $emit('toggle-number-lock')" />
        <q-btn dense outline color="primary" icon="tag" label="Присвоить номер" class="full-btn" @click="$emit('assign-number')" />
        <div class="grid2">
          <q-btn dense outline color="secondary" icon="backspace" label="Очистить" @click="$emit('clear-number')" />
          <q-btn dense outline color="warning" icon="lock" :label="shape.numberLocked ? 'Разблокировать' : 'Заблокировать'"
            @click="$emit('toggle-number-lock')" />
        </div>
        <q-btn dense outline color="primary" icon="table_chart" label="Перейти к таблице" class="full-btn" @click="$emit('open-wire-table')" />
        <div class="muted">
          Цепь: <b>{{ shape.netId || '—' }}</b><br>
          Номер цепи: <b>{{ netInfo?.number || '—' }}</b><br>
          Общий узел: <b>{{ commonNode?.name || '—' }}</b>
        </div>
        <div class="grid2">
          <q-input :dark="dark" dense outlined type="number" label="Смещение X" :model-value="round(shape.labelOffset?.x)"
            @update:model-value="(v) => upd('labelOffset', { x: Number(v), y: shape.labelOffset?.y || 0 })" />
          <q-input :dark="dark" dense outlined type="number" label="Смещение Y" :model-value="round(shape.labelOffset?.y)"
            @update:model-value="(v) => upd('labelOffset', { x: shape.labelOffset?.x || 0, y: Number(v) })" />
        </div>
        <q-toggle :dark="dark" :model-value="shape.labelVisible !== false" label="Показывать подпись"
          @update:model-value="(v) => upd('labelVisible', v)" />
        <div class="grid2">
          <q-input :dark="dark" dense outlined label="Сечение" :model-value="shape.section" @update:model-value="(v) => upd('section', v)" />
          <q-input :dark="dark" dense outlined label="Фаза" :model-value="shape.phase" @update:model-value="(v) => upd('phase', v)" />
        </div>
        <q-input :dark="dark" dense outlined label="Примечание" :model-value="shape.note" @update:model-value="(v) => upd('note', v)" />
        <div class="muted">
          Провода строятся ортогонально. Двойной клик по подписи — редактирование номера.<br>
          Точки изгиба: <b>{{ waypoints.length }}</b>.
        </div>

        <!-- Менеджмент точек изгиба -->
        <div class="wp-manager">
          <div class="wp-header">
            <span class="wp-title">Точки изгиба (waypoints)</span>
            <div class="wp-actions">
              <q-btn dense flat size="xs" icon="add" color="primary" @click="$emit('wp-add')" :title="'Добавить точку изгиба'">
                <q-tooltip>Добавить точку изгиба</q-tooltip>
              </q-btn>
              <q-btn dense flat size="xs" icon="filter_list" color="primary" @click="$emit('wp-add-mid')" :title="'Добавить в середину'">
                <q-tooltip>Добавить точку изгиба в середину маршрута</q-tooltip>
              </q-btn>
            </div>
          </div>

          <div v-if="waypoints.length === 0" class="wp-empty">
            <q-icon name="route" size="16px" />
            <span>Нет точек изгиба. Добавьте через кнопку + или двойной клик по проводу.</span>
          </div>

          <div v-else class="wp-list">
            <div
              v-for="(wp, idx) in waypoints"
              :key="idx"
              class="wp-item"
              :class="{ 'wp-item--selected': wpSelectedIndex === idx }"
              @click="$emit('wp-highlight', idx)"
            >
              <div class="wp-item-info">
                <span class="wp-item-index">#{{ idx + 1 }}</span>
                <span class="wp-item-coords">
                  X: {{ round(wp.x) }}, Y: {{ round(wp.y) }}
                </span>
              </div>
              <div class="wp-item-controls">
                <q-btn dense flat size="xs" icon="highlight_off" color="negative" @click.stop="$emit('wp-remove', idx)"
                  :title="'Удалить точку изгиба'">
                  <q-tooltip>Удалить точку изгиба #{{ idx + 1 }}</q-tooltip>
                </q-btn>
              </div>
            </div>
          </div>

          <div class="wp-hint">
            <q-icon name="info" size="12px" />
            <span>Клик — подсветить на холсте. Drag — переместить. Delete — удалить.</span>
          </div>
        </div>
        <q-btn dense outline color="primary" icon="link" label="Создать узел" class="full-btn" @click="$emit('create-junction')" />
      </template>

      <!-- Примитивы -->
      <template v-else>
        <q-input v-if="shape.type !== 'text'" :dark="dark" dense outlined label="Имя" :model-value="shape.name"
          @update:model-value="(v) => upd('name', v)" />

        <template v-if="shape.type === 'line'">
          <div class="grid2">
            <q-input :dark="dark" dense outlined type="number" label="X1" :model-value="round(shape.x1)"
              @update:model-value="(v) => upd('x1', Number(v))" />
            <q-input :dark="dark" dense outlined type="number" label="Y1" :model-value="round(shape.y1)"
              @update:model-value="(v) => upd('y1', Number(v))" />
            <q-input :dark="dark" dense outlined type="number" label="X2" :model-value="round(shape.x2)"
              @update:model-value="(v) => upd('x2', Number(v))" />
            <q-input :dark="dark" dense outlined type="number" label="Y2" :model-value="round(shape.y2)"
              @update:model-value="(v) => upd('y2', Number(v))" />
          </div>
        </template>

        <template v-else-if="shape.type === 'rectangle'">
          <div class="grid2">
            <q-input :dark="dark" dense outlined type="number" label="X" :model-value="round(shape.x)"
              @update:model-value="(v) => upd('x', Number(v))" />
            <q-input :dark="dark" dense outlined type="number" label="Y" :model-value="round(shape.y)"
              @update:model-value="(v) => upd('y', Number(v))" />
            <q-input :dark="dark" dense outlined type="number" label="Ширина" :model-value="round(shape.width)"
              @update:model-value="(v) => upd('width', Math.max(0, Number(v)))" />
            <q-input :dark="dark" dense outlined type="number" label="Высота" :model-value="round(shape.height)"
              @update:model-value="(v) => upd('height', Math.max(0, Number(v)))" />
          </div>
        </template>

        <template v-else-if="shape.type === 'circle'">
          <div class="grid2">
            <q-input :dark="dark" dense outlined type="number" label="X центра" :model-value="round(shape.x)"
              @update:model-value="(v) => upd('x', Number(v))" />
            <q-input :dark="dark" dense outlined type="number" label="Y центра" :model-value="round(shape.y)"
              @update:model-value="(v) => upd('y', Number(v))" />
            <q-input :dark="dark" dense outlined type="number" label="Радиус" :model-value="round(shape.radius)"
              @update:model-value="(v) => upd('radius', Math.max(0, Number(v)))" />
          </div>
        </template>

        <template v-else-if="shape.type === 'ellipse'">
          <div class="grid2">
            <q-input :dark="dark" dense outlined type="number" label="X центра" :model-value="round(shape.x)"
              @update:model-value="(v) => upd('x', Number(v))" />
            <q-input :dark="dark" dense outlined type="number" label="Y центра" :model-value="round(shape.y)"
              @update:model-value="(v) => upd('y', Number(v))" />
            <q-input :dark="dark" dense outlined type="number" label="RX" :model-value="round(shape.rx)"
              @update:model-value="(v) => upd('rx', Math.max(0, Number(v)))" />
            <q-input :dark="dark" dense outlined type="number" label="RY" :model-value="round(shape.ry)"
              @update:model-value="(v) => upd('ry', Math.max(0, Number(v)))" />
          </div>
        </template>

        <template v-else-if="shape.type === 'text'">
          <q-input :dark="dark" dense outlined type="textarea" label="Текст" :model-value="shape.text" @update:model-value="(v) => upd('text', v)" />
          <div class="grid2">
            <q-input :dark="dark" dense outlined type="number" label="Размер" :model-value="round(shape.fontSize)"
              @update:model-value="(v) => upd('fontSize', Math.max(1, Number(v)))" />
            <q-input :dark="dark" dense outlined label="Шрифт" :model-value="shape.fontFamily" @update:model-value="(v) => upd('fontFamily', v)" />
          </div>
        </template>

        <template v-else-if="shape.type === 'polyline' || shape.type === 'freehand'">
          <div class="muted">Точек: {{ shape.points?.length || 0 }}</div>
          <q-toggle v-if="shape.type === 'polyline'" :dark="dark" :model-value="shape.closed" label="Замкнутая"
            @update:model-value="(v) => upd('closed', v)" />
        </template>

        <div class="row-block">
          <span class="label">Поворот</span>
          <div class="quick-row">
            <q-btn v-for="deg in [0, 90, 180, 270]" :key="deg" dense outline size="sm" :label="`${deg}°`"
              :color="Math.round(shape.rotation) === deg ? 'primary' : undefined" :title="getPropsTooltip(`rotation${deg}`)"
              @click="upd('rotation', deg)" />
          </div>
        </div>

        <div class="grid2">
          <q-input :dark="dark" dense outlined type="color" label="Обводка" :model-value="shape.stroke"
            @update:model-value="(v) => upd('stroke', v)" />
          <q-input :dark="dark" dense outlined type="number" label="Толщина" step="0.5" min="0.5" :model-value="round(shape.strokeWidth)"
            @update:model-value="(v) => upd('strokeWidth', Math.max(0.5, Number(v)))" />
        </div>

        <div v-if="supportsFill" class="row-block">
          <span class="label">Заливка</span>
          <div class="quick-row">
            <q-input :dark="dark" dense outlined type="color" class="fill-input" :model-value="shape.fill === 'none' ? '#ffffff' : shape.fill"
              @update:model-value="(v) => upd('fill', v)" />
            <q-btn dense flat icon="format_color_reset" :title="getPropsTooltip('noFill')" :color="shape.fill === 'none' ? 'primary' : undefined"
              @click="upd('fill', 'none')" />
          </div>
        </div>
      </template>

      <div class="props-actions">
        <q-btn dense outline icon="content_copy" label="Дублировать" :title="getPropsTooltip('duplicate')" @click="$emit('duplicate')" />
        <q-btn dense outline icon="vertical_align_top" label="На передний план" :title="getPropsTooltip('bringFront')"
          @click="$emit('bring-front')" />
        <q-btn dense outline icon="vertical_align_bottom" label="На задний план" :title="getPropsTooltip('sendBack')" @click="$emit('send-back')" />
      </div>
    </div>
  </div>
</template>

<script setup>
import { computed } from 'vue';
import { SHAPE_TYPES } from '../pages/ShapeLibrary.js';
import { getDefinition } from '../pages/ComponentLibrary.js';
import { getPropsTooltip } from './Tooltips';

const props = defineProps({
  shape: { type: Object, default: null },
  dark: { type: Boolean, default: false },
  selectionCount: { type: Number, default: 0 },
  device: { type: Object, default: null },
  deviceTemplate: { type: Object, default: null },
  deviceInstances: { type: Array, default: () => [] },
  wireNumbering: { type: Object, default: null },
  netInfo: { type: Object, default: null },
  commonNode: { type: Object, default: null },
  wpSelectedIndex: { type: Number, default: null },
});

const emit = defineEmits(['update', 'delete', 'duplicate', 'bring-front', 'send-back', 'edit-symbol',
  'create-junction', 'add-waypoint', 'update-device', 'delete-device', 'add-part', 'select-device-parts',
  'assign-number', 'clear-number', 'toggle-number-lock', 'open-wire-table',
  'wp-add', 'wp-add-mid', 'wp-remove', 'wp-highlight']);

const def = computed(() => (props.shape?.type === 'component' ? getDefinition(props.shape.componentType) : null));

const devicePart = computed(() => {
  if (!props.deviceTemplate || !props.shape?.partId) return null;
  return (props.deviceTemplate.parts || []).find((p) => p.partId === props.shape.partId) || null;
});

const partName = computed(() => (
  devicePart.value?.name || props.shape?.partId || 'Часть'
));

const activePins = computed(() => {
  const list = props.shape?.pinList;
  if (Array.isArray(list) && list.length) return list;
  const pins = def.value?.pins || [];
  return pins.map((p) => p.name);
});

const typeName = computed(() => {
  if (!props.shape) return '';
  if (props.shape.type === 'component') return def.value?.name || 'Компонент';
  return SHAPE_TYPES[props.shape.type] || props.shape.type;
});

const supportsFill = computed(() => ['rectangle', 'circle', 'ellipse', 'polyline'].includes(props.shape?.type));

const waypoints = computed(() => {
  const wire = props.shape;
  if (!wire || wire.type !== 'wire') return [];
  return wire.waypoints || [];
});

function round(value) {
  const n = Number(value);
  return Number.isFinite(n) ? Math.round(n * 100) / 100 : 0;
}

function upd(key, value) {
  emit('update', { [key]: value });
}
</script>

<style scoped>
.properties-panel {
  display: flex;
  flex-direction: column;
  height: 100%;
  min-height: 0;
  background: #ffffff;
  color: #0f172a;
}

.properties-panel.theme-dark {
  background: #252526;
  color: #e5e7eb;
}

.props-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 6px 10px;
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

.empty {
  padding: 24px 12px;
  text-align: center;
  color: #94a3b8;
  font-size: 12px;
}

.props-body {
  flex: 1;
  min-height: 0;
  overflow-y: auto;
  padding: 8px;
  display: flex;
  flex-direction: column;
  gap: 8px;
}

.type-title {
  font-size: 13px;
  font-weight: 700;
  color: #1d4ed8;
  display: flex;
  justify-content: space-between;
  align-items: center;
}

.theme-dark .type-title {
  color: #93c5fd;
}

.type-id {
  font-size: 10px;
  color: #94a3b8;
  font-weight: 400;
}

.info-tag {
  font-size: 12px;
  font-weight: 600;
  padding: 4px 8px;
  border-radius: 6px;
  background: rgba(37, 99, 235, 0.1);
  color: #1d4ed8;
}

.theme-dark .info-tag {
  background: rgba(96, 165, 250, 0.15);
  color: #93c5fd;
}

.badge {
  display: inline-block;
  font-size: 9px;
  padding: 1px 5px;
  border-radius: 8px;
  background: #dbeafe;
  color: #1e40af;
  margin-left: 5px;
}

.badge.warn {
  background: #fde68a;
  color: #92400e;
}

.grid2 {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 6px;
}

.row-block {
  display: flex;
  flex-direction: column;
  gap: 4px;
}

.label {
  font-size: 11px;
  color: #64748b;
}

.quick-row {
  display: flex;
  gap: 4px;
  flex-wrap: wrap;
  align-items: center;
}

.full-btn {
  width: 100%;
  font-size: 11px;
}

.muted {
  font-size: 11px;
  color: #94a3b8;
  line-height: 1.5;
}

.props-actions {
  display: flex;
  flex-direction: column;
  gap: 5px;
  margin-top: 6px;
  padding-top: 8px;
  border-top: 1px solid rgba(148, 163, 184, 0.25);
}

.fill-input {
  width: 60px;
}

/* Менеджмент точек изгиба */
.wp-manager {
  border: 1px solid rgba(148, 163, 184, 0.25);
  border-radius: 8px;
  padding: 8px;
  background: rgba(241, 245, 249, 0.5);
}

.theme-dark .wp-manager {
  background: rgba(30, 41, 59, 0.5);
  border-color: rgba(71, 85, 105, 0.5);
}

.wp-header {
  display: flex;
  justify-content: space-between;
  align-items: center;
  margin-bottom: 6px;
}

.wp-title {
  font-size: 11px;
  font-weight: 700;
  color: #475569;
  text-transform: uppercase;
  letter-spacing: 0.04em;
}

.theme-dark .wp-title {
  color: #94a3b8;
}

.wp-actions {
  display: flex;
  gap: 2px;
}

.wp-empty {
  display: flex;
  align-items: center;
  gap: 6px;
  padding: 8px 4px;
  font-size: 11px;
  color: #94a3b8;
  text-align: center;
  justify-content: center;
}

.wp-list {
  display: flex;
  flex-direction: column;
  gap: 3px;
  max-height: 180px;
  overflow-y: auto;
}

.wp-item {
  display: flex;
  justify-content: space-between;
  align-items: center;
  padding: 4px 6px;
  border-radius: 6px;
  border: 1px solid transparent;
  cursor: pointer;
  transition: all 0.15s ease;
  background: #ffffff;
}

.theme-dark .wp-item {
  background: #334155;
}

.wp-item:hover {
  border-color: rgba(33, 150, 243, 0.3);
  background: rgba(219, 234, 254, 0.5);
}

.theme-dark .wp-item:hover {
  background: #475569;
}

.wp-item--selected {
  border-color: #2196f3;
  background: rgba(33, 150, 243, 0.1);
  box-shadow: 0 0 0 1px rgba(33, 150, 243, 0.2);
}

.theme-dark .wp-item--selected {
  background: rgba(33, 150, 243, 0.2);
}

.wp-item-info {
  display: flex;
  align-items: center;
  gap: 8px;
  min-width: 0;
}

.wp-item-index {
  font-size: 10px;
  font-weight: 700;
  color: #2196f3;
  background: rgba(33, 150, 243, 0.1);
  padding: 1px 5px;
  border-radius: 4px;
  white-space: nowrap;
}

.theme-dark .wp-item-index {
  background: rgba(33, 150, 243, 0.2);
  color: #93c5fd;
}

.wp-item-coords {
  font-size: 10px;
  color: #64748b;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.theme-dark .wp-item-coords {
  color: #94a3b8;
}

.wp-item-controls {
  display: flex;
  gap: 1px;
  flex-shrink: 0;
  margin-left: 4px;
}

.wp-hint {
  display: flex;
  align-items: center;
  gap: 4px;
  margin-top: 6px;
  padding-top: 6px;
  border-top: 1px solid rgba(148, 163, 184, 0.15);
  font-size: 10px;
  color: #94a3b8;
}

.theme-dark .wp-hint {
  border-color: rgba(71, 85, 105, 0.3);
}
</style>
