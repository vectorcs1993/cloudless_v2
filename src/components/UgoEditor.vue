<template>
  <q-dialog :model-value="modelValue" :maximized="maximized" persistent no-esc-dismiss no-backdrop-dismiss
    transition-show="fade" transition-hide="fade" @show="onShow" @hide="onHide"
    @update:model-value="(v) => $emit('update:modelValue', v)">
    <q-card class="sym-editor" :class="{ 'sym-editor--dark': dark }" :dark="dark">
      <!-- ============================ Заголовок ============================ -->
      <div class="sym-editor__header">
        <div class="sym-editor__title">
          <q-icon name="account_tree" size="20px" />
          <span class="ellipsis">{{ title }}</span>
          <q-badge v-if="dirty" color="warning" text-color="black" label="изменено" />
        </div>
        <q-space />
        <q-btn flat dense round icon="undo" :disable="!canUndo" @click="undo">
          <q-tooltip>Отменить (Ctrl+Z)</q-tooltip>
        </q-btn>
        <q-btn flat dense round icon="redo" :disable="!canRedo" @click="redo">
          <q-tooltip>Повторить (Ctrl+Shift+Z)</q-tooltip>
        </q-btn>
        <q-separator vertical inset />
        <q-btn flat dense round icon="zoom_in" @click="controller?.zoomIn()">
          <q-tooltip>Приблизить</q-tooltip>
        </q-btn>
        <q-btn flat dense round icon="zoom_out" @click="controller?.zoomOut()">
          <q-tooltip>Отдалить</q-tooltip>
        </q-btn>
        <q-btn flat dense :label="`${zoomPercent}%`" @click="controller?.resetZoom()">
          <q-tooltip>Масштаб 100%</q-tooltip>
        </q-btn>
        <q-btn flat dense icon="fit_screen" label="Вписать" @click="controller?.fitAll()">
          <q-tooltip>Вписать всё содержимое</q-tooltip>
        </q-btn>
        <q-separator vertical inset />
        <q-btn flat dense round :icon="maximized ? 'fullscreen_exit' : 'fullscreen'" @click="maximized = !maximized">
          <q-tooltip>{{ maximized ? 'Обычный режим' : 'Полный экран' }}</q-tooltip>
        </q-btn>
        <q-separator vertical inset />
        <PanelButton v-if="canReset" icon="restore" label="Сбросить к оригиналу" color="warning" @click="onReset" />
        <PanelButton label="Отмена" @click="close" />
        <PanelButton icon="save" label="Сохранить" @click="onSave" />
      </div>

      <!-- ============================== Тело =============================== -->
      <div class="sym-editor__body">
        <!-- Инструменты -->
        <div class="sym-editor__tools">
          <q-btn v-for="t in tools" :key="t.value" class="sym-tool" dense :outline="tool !== t.value" :title="`${t.label}`"
            :color="tool === t.value ? 'primary' : undefined" :icon="t.icon" @click="selectTool(t.value)">
          </q-btn>
          <q-separator class="q-my-sm" />
        </div>

        <!-- Холст -->
        <div ref="canvasHost" class="sym-editor__canvas">
          <PanelInput v-if="textInput.open" v-model="textInput.value" class="sym-text-input" dense outlined
            :dark="dark" autofocus label="Текст" :style="textInputStyle"
            @keydown.enter.prevent="commitText" @keydown.esc.prevent="cancelText" @blur="commitText" />
        </div>

        <!-- Свойства -->
        <div class="sym-editor__props">
          <q-banner v-if="errors.length" dense class="bg-negative text-white q-mb-sm">
            <div v-for="(err, i) in errors" :key="`e${i}`">{{ err }}</div>
          </q-banner>
          <q-banner v-if="warnings.length" dense class="bg-warning text-black q-mb-sm">
            <div v-for="(warn, i) in warnings" :key="`w${i}`">{{ warn }}</div>
          </q-banner>

          <!-- Метаданные -->
          <div class="prop-section">
            <div class="prop-title">УГО</div>
            <PanelInput dense outlined :dark="dark" label="Название" :model-value="ugoMeta.name"
              @focus="beginFieldEdit" @blur="endFieldEdit"
              @update:model-value="(v) => setMeta('name', v)" />
            <PanelSelect dense outlined :dark="dark" label="Категория" :model-value="ugoMeta.cat"
              :options="catOptions" emit-value map-options
              @update:model-value="(v) => setMetaDiscrete('cat', v)" />
            <div class="prop-row">
              <PanelInput dense outlined :dark="dark" type="number" label="labelX" :model-value="ugoMeta.labelX"
                @focus="beginFieldEdit" @blur="endFieldEdit"
                @update:model-value="(v) => setMetaNumber('labelX', v)" />
              <PanelInput dense outlined :dark="dark" type="number" label="labelY" :model-value="ugoMeta.labelY"
                @focus="beginFieldEdit" @blur="endFieldEdit"
                @update:model-value="(v) => setMetaNumber('labelY', v)" />
              <q-btn flat dense round size="sm" icon="visibility" :color="showBcoLabel ? 'primary' : undefined"
                @click="showBcoLabel = !showBcoLabel; controllerRef?.setShowBcoLabel(showBcoLabel)">
                <q-tooltip>Показать БЦО на холсте</q-tooltip>
              </q-btn>
              <div class="prop-mono prop-mono--inline">код: {{ ugoMeta.ugoCode || '—' }}</div>
            </div>
          </div>

          <!-- Границы -->
          <div class="prop-section">
            <div class="prop-title">Границы символа (vb)</div>
            <div class="prop-row">
              <PanelSelect dense outlined :dark="dark" label="Режим" :model-value="viewBoxView.mode"
                :options="vbModeOptions" emit-value map-options
                @update:model-value="setVbMode" />
              <PanelButton label="Авто" @click="autoVb" />
            </div>
            <div v-if="viewBoxView.mode === 'manual'" class="prop-grid prop-grid--2">
              <PanelInput v-for="f in ['x', 'y', 'w', 'h']" :key="f" dense outlined :dark="dark" type="number" :label="f.toUpperCase()"
                :model-value="viewBoxView.vb[f]" @focus="beginFieldEdit" @blur="endFieldEdit"
                @update:model-value="(v) => setVbNumber(f, v)" />
            </div>
            <div v-else class="prop-mono">
              x {{ viewBoxView.vb.x }} · y {{ viewBoxView.vb.y }} · w {{ viewBoxView.vb.w }} · h {{ viewBoxView.vb.h }}
            </div>
          </div>

          <!-- Сетка и привязки -->
          <div class="prop-section">
            <div class="prop-title">Сетка и привязки</div>
            <div class="prop-row">
              <PanelInput dense outlined :dark="dark" type="number" label="Шаг сетки" :model-value="gridStep"
                @update:model-value="setGridStep" />
              <PanelInput dense outlined :dark="dark" type="number" label="Шаг привязки" :model-value="snapStep"
                @update:model-value="setSnapStep" />
            </div>
            <q-toggle dense :dark="dark" label="Показать сетку" :model-value="showGrid" @update:model-value="setShowGrid" />
            <q-toggle dense :dark="dark" label="Границы символа" :model-value="showViewBox" @update:model-value="setShowViewBox" />
            <div class="prop-grid prop-grid--2">
              <q-toggle dense :dark="dark" label="К сетке" :model-value="snapOptions.grid" @update:model-value="(v) => setSnap('grid', v)" />
              <q-toggle dense :dark="dark" label="К выводам" :model-value="snapOptions.pins" @update:model-value="(v) => setSnap('pins', v)" />
              <q-toggle dense :dark="dark" label="К концам" :model-value="snapOptions.endpoints" @update:model-value="(v) => setSnap('endpoints', v)" />
              <q-toggle dense :dark="dark" label="К серединам" :model-value="snapOptions.midpoints" @update:model-value="(v) => setSnap('midpoints', v)" />
              <q-toggle dense :dark="dark" label="К центрам" :model-value="snapOptions.centers" @update:model-value="(v) => setSnap('centers', v)" />
              <q-toggle dense :dark="dark" label="К пересечениям" :model-value="snapOptions.intersections" @update:model-value="(v) => setSnap('intersections', v)" />
            </div>
          </div>

          <!-- Выводы -->
          <div class="prop-section">
            <div class="prop-title">
              Выводы ({{ counts.pins }})
              <q-btn flat dense round size="sm" icon="add" color="primary" @click="addPin" />
            </div>
            <div v-if="pinError" class="prop-error">{{ pinError }}</div>
            <div v-for="(pin, idx) in pinsList" :key="idx" class="pin-row" :class="{ 'pin-row--sel': isPinSelected(pin) }">
              <div class="pin-row__head">
                <PanelInput dense outlined :dark="dark" label="Имя" :model-value="pin.name" class="pin-row__name"
                  @focus="beginFieldEdit" @blur="endFieldEdit"
                  @update:model-value="(v) => onPinNameInput(pin, v)" />
                <q-btn flat dense round size="sm" icon="my_location" @click="controller?.selectPin(pin.name)">
                  <q-tooltip>Выделить вывод</q-tooltip>
                </q-btn>
                <q-btn flat dense round size="sm" color="negative" icon="delete" @click="removePin(pin)">
                  <q-tooltip>Удалить вывод</q-tooltip>
                </q-btn>
              </div>
              <div class="prop-grid prop-grid--4">
                <PanelInput dense outlined :dark="dark" type="number" label="X" :model-value="pin.x"
                  @focus="beginFieldEdit" @blur="endFieldEdit"
                  @update:model-value="(v) => onPinCoord(pin, 'x', v)" />
                <PanelInput dense outlined :dark="dark" type="number" label="Y" :model-value="pin.y"
                  @focus="beginFieldEdit" @blur="endFieldEdit"
                  @update:model-value="(v) => onPinCoord(pin, 'y', v)" />
                <PanelInput dense outlined :dark="dark" type="number" label="ΔX" :model-value="pin.labelDx"
                  @focus="beginFieldEdit" @blur="endFieldEdit"
                  @update:model-value="(v) => onPinCoord(pin, 'labelDx', v)" />
                <PanelInput dense outlined :dark="dark" type="number" label="ΔY" :model-value="pin.labelDy"
                  @focus="beginFieldEdit" @blur="endFieldEdit"
                  @update:model-value="(v) => onPinCoord(pin, 'labelDy', v)" />
              </div>
            </div>
            <div v-if="!pinsList.length" class="prop-hint">Инструмент «Вывод» добавит точку подключения.</div>
          </div>

          <!-- Свойства примитива -->
          <div v-if="selectedPrimitive" class="prop-section">
            <div class="prop-title">Примитив: {{ primitiveTypeLabel(selectedPrimitive.type) }}</div>
            <div class="prop-row">
              <PanelInput dense outlined :dark="dark" type="number" label="Поворот°" :model-value="selectedPrimitive.rotation || 0"
                @focus="beginFieldEdit" @blur="endFieldEdit"
                @update:model-value="(v) => setPrimitiveNumber('rotation', v)" />
              <PanelInput dense outlined :dark="dark" type="number" label="Толщина" :model-value="selectedPrimitive.strokeWidth ?? 2"
                min="0.5" step="0.5" @focus="beginFieldEdit" @blur="endFieldEdit"
                @update:model-value="(v) => setPrimitiveNumber('strokeWidth', v)" />
              <PanelSelect dense outlined :dark="dark" label="Тип линии" :model-value="selectedPrimitive.lineType || 'solid'"
                :options="LINE_TYPE_OPTIONS" emit-value map-options
                @update:model-value="(v) => setPrimitiveFlag('lineType', v)" />
              <PanelButton icon="flip_to_front" label="Вперёд" @click="controller?.bringSelectionToFront()" />
              <PanelButton icon="flip_to_back" label="Назад" @click="controller?.sendSelectionToBack()" />
            </div>

            <div v-if="selectedPrimitive.type === 'line'" class="prop-grid prop-grid--4">
              <PanelInput v-for="f in ['x1', 'y1', 'x2', 'y2']" :key="f" dense outlined :dark="dark" type="number" :label="f.toUpperCase()"
                :model-value="selectedPrimitive[f]" @focus="beginFieldEdit" @blur="endFieldEdit"
                @update:model-value="(v) => setPrimitiveNumber(f, v)" />
            </div>

            <div v-else-if="selectedPrimitive.type === 'rect'" class="prop-grid prop-grid--4">
              <PanelInput v-for="f in ['x', 'y', 'w', 'h']" :key="f" dense outlined :dark="dark" type="number" :label="f.toUpperCase()"
                :model-value="selectedPrimitive[f]" @focus="beginFieldEdit" @blur="endFieldEdit"
                @update:model-value="(v) => setPrimitiveNumber(f, v)" />
              <PanelInput dense outlined :dark="dark" type="number" label="RX" :model-value="selectedPrimitive.rx"
                @focus="beginFieldEdit" @blur="endFieldEdit"
                @update:model-value="(v) => setPrimitiveNumber('rx', v)" />
              <q-toggle dense :dark="dark" label="Заливка" :model-value="!!selectedPrimitive.filled"
                @update:model-value="(v) => setPrimitiveFlag('filled', v)" />
            </div>

            <div v-else-if="selectedPrimitive.type === 'circle'" class="prop-grid prop-grid--4">
              <PanelInput v-for="f in ['cx', 'cy', 'r']" :key="f" dense outlined :dark="dark" type="number" :label="f.toUpperCase()"
                :model-value="selectedPrimitive[f]" @focus="beginFieldEdit" @blur="endFieldEdit"
                @update:model-value="(v) => setPrimitiveNumber(f, v)" />
              <q-toggle dense :dark="dark" label="Заливка" :model-value="!!selectedPrimitive.filled"
                @update:model-value="(v) => setPrimitiveFlag('filled', v)" />
            </div>

            <div v-else-if="selectedPrimitive.type === 'ellipse'" class="prop-grid prop-grid--4">
              <PanelInput v-for="f in ['cx', 'cy', 'rx', 'ry']" :key="f" dense outlined :dark="dark" type="number" :label="f.toUpperCase()"
                :model-value="selectedPrimitive[f]" @focus="beginFieldEdit" @blur="endFieldEdit"
                @update:model-value="(v) => setPrimitiveNumber(f, v)" />
              <q-toggle dense :dark="dark" label="Заливка" :model-value="!!selectedPrimitive.filled"
                @update:model-value="(v) => setPrimitiveFlag('filled', v)" />
            </div>

            <div v-else-if="selectedPrimitive.type === 'arc'" class="prop-grid prop-grid--4">
              <PanelInput v-for="f in ['cx', 'cy']" :key="f" dense outlined :dark="dark" type="number" :label="f.toUpperCase()"
                :model-value="selectedPrimitive[f]" @focus="beginFieldEdit" @blur="endFieldEdit"
                @update:model-value="(v) => setPrimitiveNumber(f, v)" />
              <PanelInput dense outlined :dark="dark" type="number" label="R" :model-value="selectedPrimitive.r"
                @focus="beginFieldEdit" @blur="endFieldEdit"
                @update:model-value="(v) => setPrimitiveNumber('r', v)" />
              <PanelInput dense outlined :dark="dark" type="number" label="Нач. угол°" :model-value="selectedPrimitive.startAngle ?? 0"
                @focus="beginFieldEdit" @blur="endFieldEdit"
                @update:model-value="(v) => setPrimitiveNumber('startAngle', v)" />
              <PanelInput dense outlined :dark="dark" type="number" label="Кон. угол°" :model-value="selectedPrimitive.endAngle ?? 90"
                @focus="beginFieldEdit" @blur="endFieldEdit"
                @update:model-value="(v) => setPrimitiveNumber('endAngle', v)" />
              <q-toggle dense :dark="dark" label="Заливка" :model-value="!!selectedPrimitive.filled"
                @update:model-value="(v) => setPrimitiveFlag('filled', v)" />
            </div>

            <div v-else-if="selectedPrimitive.type === 'polyline'" class="prop-grid prop-grid--2">
              <q-toggle dense :dark="dark" label="Замкнутая" :model-value="!!selectedPrimitive.closed"
                @update:model-value="(v) => setPrimitiveFlag('closed', v)" />
              <q-toggle dense :dark="dark" label="Заливка" :model-value="!!selectedPrimitive.filled"
                @update:model-value="(v) => setPrimitiveFlag('filled', v)" />
              <div class="prop-mono">Точек: {{ (selectedPrimitive.points || []).length }}</div>
            </div>

            <div v-else-if="selectedPrimitive.type === 'text'" class="prop-grid prop-grid--2">
              <PanelInput dense outlined :dark="dark" type="number" label="X" :model-value="selectedPrimitive.x"
                @focus="beginFieldEdit" @blur="endFieldEdit"
                @update:model-value="(v) => setPrimitiveNumber('x', v)" />
              <PanelInput dense outlined :dark="dark" type="number" label="Y" :model-value="selectedPrimitive.y"
                @focus="beginFieldEdit" @blur="endFieldEdit"
                @update:model-value="(v) => setPrimitiveNumber('y', v)" />
              <PanelInput dense outlined :dark="dark" type="number" label="Размер" :model-value="selectedPrimitive.size"
                @focus="beginFieldEdit" @blur="endFieldEdit"
                @update:model-value="(v) => setPrimitiveNumber('size', v)" />
              <PanelSelect dense outlined :dark="dark" label="Выравнивание" :model-value="selectedPrimitive.anchor"
                :options="anchorOptions" emit-value map-options
                @update:model-value="(v) => setPrimitiveFlag('anchor', v)" />
              <PanelInput dense outlined :dark="dark" label="Текст" :model-value="selectedPrimitive.text" class="prop-span-2"
                @focus="beginFieldEdit" @blur="endFieldEdit"
                @update:model-value="(v) => setPrimitiveFlag('text', v)" />
            </div>

            <div v-else-if="selectedPrimitive.type === 'path'" class="prop-grid">
              <PanelInput dense outlined :dark="dark" type="textarea" autogrow label="SVG path d"
                :model-value="selectedPrimitive.d"
                @focus="beginFieldEdit" @blur="endFieldEdit"
                @update:model-value="(v) => setPrimitiveFlag('d', v)" />
              <q-toggle dense :dark="dark" label="Заливка" :model-value="!!selectedPrimitive.filled"
                @update:model-value="(v) => setPrimitiveFlag('filled', v)" />
            </div>

            <div v-if="selection.elements.length > 0" class="prop-actions">
              <PanelButton icon="content_copy" label="Дублировать" @click="controller?.duplicateSelection()" />
              <PanelButton icon="delete" label="Удалить" color="negative" @click="controller?.deleteSelection()" />
            </div>
          </div>
          <div v-else class="prop-section">
            <div class="prop-title">Примитив</div>
            <div class="prop-hint">Выделите примитив на холсте, чтобы изменить его свойства.</div>
          </div>
        </div>
      </div>

      <!-- ============================ Статус-бар =========================== -->
      <div class="sym-editor__status">
        <span>X: {{ formatNumber(cursor.x) }}</span>
        <span>Y: {{ formatNumber(cursor.y) }}</span>
        <span>Масштаб: {{ zoomPercent }}%</span>
        <span>Сетка: {{ gridStep }}</span>
        <span>Привязка: {{ snapStep }}</span>
        <span>Элементов: {{ counts.elements }}</span>
        <span>Выводов: {{ counts.pins }}</span>
        <span v-if="cursor.snapType" class="sym-editor__snap">Привязка: {{ snapLabel(cursor.snapType) }}</span>
        <q-space />
        <span class="sym-editor__hint">Колесо — масштаб · СКМ/пробел — панорама · Esc — отмена</span>
      </div>
    </q-card>
  </q-dialog>
</template>

<script setup>
import { computed, nextTick, onBeforeUnmount, onMounted, reactive, ref, shallowRef } from 'vue';
import { CATEGORIES } from '../pages/ComponentLibrary.js';
import { UgoDocument, makeUgoId } from '../pages/UgoDocument.js';
import { UgoEditorCanvas } from '../pages/UgoEditorCanvas.js';
import { HistoryManager } from '../pages/HistoryManager.js';
import PanelButton from './PanelButton.vue';
import PanelInput from './PanelInput.vue';
import PanelSelect from './PanelSelect.vue';

const props = defineProps({
  modelValue: { type: Boolean, default: false },
  mode: { type: String, default: 'create' },
  componentData: { type: Object, default: null },
  builtinType: { type: String, default: '' },
  canReset: { type: Boolean, default: false },
  dark: { type: Boolean, default: false },
});

const emit = defineEmits(['update:modelValue', 'save', 'reset']);

const canvasHost = ref(null);
const controllerRef = shallowRef(null);
const controller = computed(() => controllerRef.value);
const ugoDoc = shallowRef(new UgoDocument());
const revision = ref(0);
const dirty = ref(false);
const tool = ref('select');
const maximized = ref(true);
const errors = ref([]);
const warnings = ref([]);
const pinError = ref('');
const selection = ref({ elements: [], pins: [], elementIds: [], pinNames: [] });
const cursor = ref({ x: 0, y: 0, snapType: '' });
const zoomPercent = ref(100);

const gridStep = ref(5);
const snapStep = ref(1);
const showGrid = ref(true);
const showViewBox = ref(true);
const showBcoLabel = ref(false);
const snapOptions = reactive({
  grid: true,
  pins: true,
  endpoints: true,
  midpoints: true,
  centers: true,
  intersections: true,
});

const textInput = ref({ open: false, x: 0, y: 0, value: '', left: 0, top: 0 });

const history = new HistoryManager(200);
const canUndo = ref(false);
const canRedo = ref(false);

const catOptions = CATEGORIES.filter((c) => c.id !== 'all').map((c) => ({ label: c.name, value: c.id }));
const vbModeOptions = [
  { label: 'Авто по содержимому', value: 'auto' },
  { label: 'Вручную', value: 'manual' },
];
const anchorOptions = [
  { label: 'По центру', value: 'middle' },
  { label: 'Слева', value: 'start' },
  { label: 'Справа', value: 'end' },
];

const LINE_TYPE_OPTIONS = [
  { label: 'Сплошная', value: 'solid' },
  { label: 'Пунктирная', value: 'dashed' },
  { label: 'Точечная', value: 'dotted' },
];

const LINE_TYPE_ICONS = {
  solid: '—',
  dashed: '⸺',
  dotted: '···',
};

const LINE_TYPE_LABELS = {
  solid: 'Сплошная',
  dashed: 'Пунктир',
  dotted: 'Точечная',
};

const tools = [
  { value: 'select', icon: 'near_me', label: 'Выделение' },
  { value: 'hand', icon: 'pan_tool', label: 'Рука / панорама' },
  { value: 'line', icon: 'horizontal_rule', label: 'Линия' },
  { value: 'rect', icon: 'crop_square', label: 'Прямоугольник' },
  { value: 'circle', icon: 'radio_button_unchecked', label: 'Круг' },
  { value: 'ellipse', icon: 'panorama_fish_eye', label: 'Эллипс' },
  { value: 'arc', icon: 'adjust', label: 'Дуга' },
  { value: 'polyline', icon: 'polyline', label: 'Ломаная' },
  { value: 'freehand', icon: 'gesture', label: 'Кривая' },
  { value: 'text', icon: 'text_fields', label: 'Текст' },
  { value: 'pin', icon: 'electrical_services', label: 'Вывод' },
];

const TYPE_LABELS = {
  line: 'линия',
  rect: 'прямоугольник',
  circle: 'круг',
  ellipse: 'эллипс',
  arc: 'дуга',
  polyline: 'ломаная',
  polygon: 'полигон',
  path: 'кривая',
  text: 'текст',
};

// ---------------------------------------------------------------------------
// Вычисляемые представления (реагируют на revision)
// ---------------------------------------------------------------------------

const ugoMeta = computed(() => {
  revision.value;
  const d = ugoDoc.value;
  return {
    name: d.name,
    prefix: d.prefix,
    defaultBcoPrefix: d.defaultBcoPrefix,
    cat: d.cat,
    labelX: d.labelX,
    labelY: d.labelY,
    ugoCode: d.ugoCode,
  };
});

const viewBoxView = computed(() => {
  revision.value;
  const d = ugoDoc.value;
  return { mode: d.vbMode, vb: d.getEffectiveViewBox() };
});

const pinsList = computed(() => {
  revision.value;
  return ugoDoc.value.pins;
});

const counts = computed(() => {
  revision.value;
  return { elements: ugoDoc.value.elements.length, pins: ugoDoc.value.pins.length };
});

const selectedPrimitive = computed(() => {
  revision.value;
  return selection.value.elements[0] || null;
});

const textInputStyle = computed(() => ({
  left: `${textInput.value.left}px`,
  top: `${textInput.value.top}px`,
}));

const title = computed(() => {
  const name = ugoMeta.value.name || 'без названия';
  if (props.mode === 'edit-custom') return `Редактирование УГО: ${name}`;
  if (props.mode === 'edit-builtin') return `Встроенное УГО: ${name}`;
  return 'Создание УГО';
});

// ---------------------------------------------------------------------------
// Инициализация
// ---------------------------------------------------------------------------

function ensureCanvas() {
  if (!canvasHost.value) return;
  if (controllerRef.value) return;
  controllerRef.value = new UgoEditorCanvas(canvasHost.value, {
    document: ugoDoc.value,
    dark: props.dark,
    onBeforeChange: pushHistory,
    onChange: () => {
      bump();
      dirty.value = true;
      refreshHistory();
    },
    onSelectionChange: (sel) => {
      selection.value = sel;
    },
    onCursorMove: (value) => {
      cursor.value = value;
      if (Number.isFinite(Number(value?.scale))) {
        zoomPercent.value = Math.round(Number(value.scale) * 100);
      }
    },
    onViewportChange: (value) => {
      zoomPercent.value = Math.round((Number(value?.scale) || 1) * 100);
    },
    onRequestText: (info) => openTextInput(info),
  });
}

function buildUgoDoc() {
  const data = props.componentData;
  if (!data) {
    return new UgoDocument({
      type: props.builtinType || null,
      ugoCode: props.builtinType || null,
      name: '',
      prefix: 'X',
      defaultBcoPrefix: '',
      cat: 'custom',
      labelY: 30,
      vbMode: 'auto',
      elements: [],
      pins: [],
    });
  }
  return new UgoDocument({
    ...data,
    type: data.type || props.builtinType || null,
    ugoCode: data.ugoCode || props.builtinType || null,
    vbMode: data.vbMode || 'auto',
  });
}

function loadUgoDoc() {
  const nextDoc = buildUgoDoc();
  ugoDoc.value = nextDoc;
  if (controllerRef.value) controllerRef.value.setDocument(nextDoc);
  selection.value = { elements: [], pins: [], elementIds: [], pinNames: [] };
  errors.value = [];
  warnings.value = [];
  pinError.value = '';
  dirty.value = false;
  tool.value = 'select';
  showBcoLabel.value = false;
  controllerRef.value?.setTool('select');
  history.reset(JSON.stringify({ doc: nextDoc.toSnapshot(), selection: { elements: [], pins: [] } }));
  refreshHistory();
  bump();
  const fit = () => {
    const ctrl = controllerRef.value;
    if (!ctrl) return;
    ctrl.resize();
    ctrl.requestFit();
    zoomPercent.value = Math.round((Number(ctrl.viewport?.scale) || 1) * 100);
  };
  nextTick(() => requestAnimationFrame(fit));
  // Повторный fit после завершения анимации открытия диалога
  setTimeout(fit, 120);
  setTimeout(fit, 320);
}

let zoomSyncTimer = null;

function startZoomSync() {
  stopZoomSync();
  zoomSyncTimer = setInterval(() => {
    const ctrl = controllerRef.value;
    if (!ctrl) return;
    const percent = Math.round((Number(ctrl.viewport?.scale) || 1) * 100);
    if (percent !== zoomPercent.value) zoomPercent.value = percent;
  }, 120);
}

function stopZoomSync() {
  if (zoomSyncTimer) {
    clearInterval(zoomSyncTimer);
    zoomSyncTimer = null;
  }
}

async function onShow() {
  await nextTick();
  ensureCanvas();
  loadUgoDoc();
  startZoomSync();
}

function onHide() {
  stopZoomSync();
  if (controllerRef.value) {
    controllerRef.value.destroy();
    controllerRef.value = null;
  }
}

onMounted(() => {
  window.addEventListener('keydown', onKeyDown);
  window.addEventListener('keyup', onKeyUp);
});

onBeforeUnmount(() => {
  stopZoomSync();
  window.removeEventListener('keydown', onKeyDown);
  window.removeEventListener('keyup', onKeyUp);
  if (controllerRef.value) {
    controllerRef.value.destroy();
    controllerRef.value = null;
  }
});

// ---------------------------------------------------------------------------
// История
// ---------------------------------------------------------------------------

function bump() {
  revision.value += 1;
}

function snapshot() {
  return JSON.stringify({
    doc: ugoDoc.value.toSnapshot(),
    selection: {
      elements: Array.from(selection.value.elementIds || []),
      pins: Array.from(selection.value.pinNames || []),
    },
  });
}

function pushHistory() {
  history.push(snapshot());
  refreshHistory();
}

function refreshHistory() {
  canUndo.value = history.canUndo();
  canRedo.value = history.canRedo();
}

function restoreSnapshot(serialized) {
  if (!serialized) return;
  let parsed;
  try {
    parsed = JSON.parse(serialized);
  } catch (e) {
    return;
  }
  const nextDoc = new UgoDocument(parsed.doc || {});
  ugoDoc.value = nextDoc;
  if (controllerRef.value) {
    controllerRef.value.setDocument(nextDoc);
    const sel = parsed.selection || {};
    controllerRef.value.setSelection(sel.elements || [], sel.pins || []);
  }
  dirty.value = true;
  bump();
  refreshHistory();
}

function undo() {
  const previous = history.undo(snapshot());
  if (previous) restoreSnapshot(previous);
}

function redo() {
  const next = history.redo(snapshot());
  if (next) restoreSnapshot(next);
}

// ---------------------------------------------------------------------------
// Поля и метаданные
// ---------------------------------------------------------------------------

let fieldEditPushed = false;

function beginFieldEdit() {
  fieldEditPushed = false;
}

function endFieldEdit() {
  fieldEditPushed = false;
}

function ensureFieldHistory() {
  if (fieldEditPushed) return;
  pushHistory();
  fieldEditPushed = true;
}

function setMeta(field, value) {
  ensureFieldHistory();
  ugoDoc.value[field] = value;
  dirty.value = true;
  bump();
}

function setMetaNumber(field, value) {
  ensureFieldHistory();
  ugoDoc.value[field] = Number(value) || 0;
  dirty.value = true;
  bump();
}

function setMetaDiscrete(field, value) {
  pushHistory();
  fieldEditPushed = true;
  ugoDoc.value[field] = value;
  dirty.value = true;
  bump();
}

function setVbMode(mode) {
  pushHistory();
  ugoDoc.value.vbMode = mode;
  if (mode === 'manual') ugoDoc.value.vb = { ...ugoDoc.value.computeViewBox() };
  dirty.value = true;
  bump();
}

function autoVb() {
  pushHistory();
  ugoDoc.value.vbMode = 'auto';
  ugoDoc.value.vb = ugoDoc.value.computeViewBox();
  dirty.value = true;
  bump();
}

function setVbNumber(field, value) {
  ensureFieldHistory();
  ugoDoc.value.vb[field] = Number(value) || 0;
  dirty.value = true;
  bump();
}

function setPrimitiveNumber(field, value) {
  const el = selectedPrimitive.value;
  if (!el) return;
  ensureFieldHistory();
  el[field] = Number(value) || 0;
  dirty.value = true;
  bump();
  controllerRef.value?.scheduleRender();
}

function setPrimitiveFlag(field, value) {
  const el = selectedPrimitive.value;
  if (!el) return;
  ensureFieldHistory();
  el[field] = value;
  dirty.value = true;
  bump();
  controllerRef.value?.scheduleRender();
}

// ---------------------------------------------------------------------------
// Выводы
// ---------------------------------------------------------------------------

function isPinSelected(pin) {
  return (selection.value.pinNames || []).some((name) => String(name) === String(pin.name));
}

function onPinNameInput(pin, value) {
  const next = String(value == null ? '' : value).trim();
  if (next === pin.name) return;
  if (!next) {
    pinError.value = 'Имя вывода не может быть пустым';
    bump();
    return;
  }
  const conflict = ugoDoc.value.pins.some((p) => p !== pin && String(p.name) === next);
  if (conflict) {
    pinError.value = `Вывод «${next}» уже существует`;
    bump();
    return;
  }
  const oldName = String(pin.name);
  ensureFieldHistory();
  pin.name = next;
  pinError.value = '';
  dirty.value = true;
  bump();
  const ctrl = controllerRef.value;
  if (ctrl) {
    if (ctrl.selection && ctrl.selection.pins && ctrl.selection.pins.has(oldName)) {
      ctrl.selection.pins.delete(oldName);
      ctrl.selection.pins.add(next);
    }
    ctrl.notifySelection();
    ctrl.scheduleRender();
  }
}

function onPinCoord(pin, field, value) {
  ensureFieldHistory();
  pin[field] = Number(value) || 0;
  dirty.value = true;
  bump();
  controllerRef.value?.scheduleRender();
}

function addPin() {
  pushHistory();
  const pin = ugoDoc.value.addPin(0, 0);
  controllerRef.value?.selectPin(pin.name);
  dirty.value = true;
  bump();
  controllerRef.value?.scheduleRender();
}

function removePin(pin) {
  pushHistory();
  ugoDoc.value.removePin(pin.name);
  pinError.value = '';
  dirty.value = true;
  bump();
  controllerRef.value?.notifySelection();
  controllerRef.value?.scheduleRender();
}

// ---------------------------------------------------------------------------
// Сетка и привязки
// ---------------------------------------------------------------------------

function setGridStep(value) {
  gridStep.value = Math.max(0.1, Number(value) || 0.1);
  controllerRef.value?.setGridStep(gridStep.value);
}

function setSnapStep(value) {
  snapStep.value = Math.max(0.1, Number(value) || 0.1);
  controllerRef.value?.setSnapStep(snapStep.value);
}

function setShowGrid(value) {
  showGrid.value = !!value;
  controllerRef.value?.setShowGrid(showGrid.value);
}

function setShowViewBox(value) {
  showViewBox.value = !!value;
  controllerRef.value?.setShowViewBox(showViewBox.value);
}

function setSnap(key, value) {
  snapOptions[key] = !!value;
  controllerRef.value?.setSnapOption(key, !!value);
}

// ---------------------------------------------------------------------------
// Инструменты и текст
// ---------------------------------------------------------------------------

function selectTool(value) {
  tool.value = value;
  controllerRef.value?.setTool(value);
  if (value !== 'select') cancelText();
}

function openTextInput(info) {
  textInput.value = {
    open: true,
    x: info.x,
    y: info.y,
    value: '',
    left: Math.max(4, Math.min(info.screenX, (controllerRef.value?.width || 800) - 170)),
    top: Math.max(4, Math.min(info.screenY, (controllerRef.value?.height || 600) - 60)),
  };
}

function commitText() {
  if (!textInput.value.open) return;
  const value = String(textInput.value.value || '').trim();
  const pos = { x: textInput.value.x, y: textInput.value.y };
  textInput.value.open = false;
  if (!value) return;
  pushHistory();
  const el = {
    type: 'text',
    x: pos.x,
    y: pos.y,
    text: value,
    size: 10,
    anchor: 'middle',
    rotation: 0,
    _id: makeUgoId('el'),
  };
  ugoDoc.value.elements.push(el);
  controllerRef.value?.selectElement(el, false);
  dirty.value = true;
  bump();
  controllerRef.value?.scheduleRender();
}

function cancelText() {
  textInput.value.open = false;
}

// ---------------------------------------------------------------------------
// Сохранение
// ---------------------------------------------------------------------------

function onSave() {
  errors.value = [];
  warnings.value = [];
  const validation = ugoDoc.value.validate();
  if (!validation.ok) {
    errors.value = validation.errors;
    return;
  }
  warnings.value = validation.warnings;
  const data = ugoDoc.value.toLibraryData();
  emit('save', {
    mode: props.mode,
    builtinType: props.builtinType || ugoDoc.value.type || '',
    data,
  });
}

function onReset() {
  emit('reset', props.builtinType);
}

function close() {
  emit('update:modelValue', false);
}

// ---------------------------------------------------------------------------
// Клавиатура
// ---------------------------------------------------------------------------

function isTypingTarget(event) {
  const t = event.target;
  if (!t) return false;
  const tag = String(t.tagName || '').toUpperCase();
  return tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || t.isContentEditable;
}

function onKeyDown(event) {
  if (!props.modelValue) return;
  if (event.code === 'Space') {
    if (!isTypingTarget(event)) {
      controllerRef.value?.setSpaceDown(true);
      event.preventDefault();
    }
    return;
  }
  controllerRef.value?.setShiftKey(event.shiftKey);
  if (isTypingTarget(event)) return;
  const ctrl = event.ctrlKey || event.metaKey;
  const key = String(event.key || '').toLowerCase();

  if (ctrl && key === 'z') {
    event.preventDefault();
    if (event.shiftKey) redo();
    else undo();
    return;
  }
  if (ctrl && key === 'y') {
    event.preventDefault();
    redo();
    return;
  }
  if (ctrl && key === 'a') {
    event.preventDefault();
    controllerRef.value?.selectAll();
    return;
  }
  if (ctrl && key === 'c') {
    event.preventDefault();
    controllerRef.value?.copySelection();
    return;
  }
  if (ctrl && key === 'v') {
    event.preventDefault();
    controllerRef.value?.pasteClipboard();
    return;
  }
  if (ctrl && key === 'd') {
    event.preventDefault();
    controllerRef.value?.duplicateSelection();
    return;
  }
  if (event.key === 'Delete' || event.key === 'Backspace') {
    event.preventDefault();
    controllerRef.value?.deleteSelection();
    return;
  }
  if (event.key === 'Escape') {
    event.preventDefault();
    const ctrl = controllerRef.value;
    if (textInput.value.open) {
      cancelText();
      return;
    }
    // 1) Отмена текущего рисования/трансформации — остаёмся в «Выделении»
    if (ctrl && ctrl.hasActiveDrawing()) {
      ctrl.cancelCurrent();
      if (tool.value !== 'select') selectTool('select');
      return;
    }
    // 2) Снятие выделения
    const hasSelection = (selection.value.elementIds || []).length > 0
      || (selection.value.pinNames || []).length > 0;
    if (hasSelection) {
      ctrl?.clearSelection();
      return;
    }
    // 3) Возврат к инструменту «Выделение»
    if (tool.value !== 'select') selectTool('select');
    return;
  }
  if (event.key === 'Enter') {
    if (tool.value === 'polyline') {
      event.preventDefault();
      controllerRef.value?.finishPolyline();
    }
    return;
  }
  if (event.key.startsWith('Arrow')) {
    event.preventDefault();
    const step = event.shiftKey ? snapStep.value * 10 : snapStep.value;
    let dx = 0;
    let dy = 0;
    if (event.key === 'ArrowLeft') dx = -step;
    else if (event.key === 'ArrowRight') dx = step;
    else if (event.key === 'ArrowUp') dy = -step;
    else if (event.key === 'ArrowDown') dy = step;
    controllerRef.value?.moveSelectionBy(dx, dy);
  }
}

function onKeyUp(event) {
  if (event.code === 'Space') controllerRef.value?.setSpaceDown(false);
  controllerRef.value?.setShiftKey(event.shiftKey);
}

// ---------------------------------------------------------------------------
// Утилиты отображения
// ---------------------------------------------------------------------------

function formatNumber(value) {
  const n = Number(value);
  if (!Number.isFinite(n)) return '0';
  return String(Math.round(n * 100) / 100);
}

function primitiveTypeLabel(type) {
  return TYPE_LABELS[type] || type || '';
}

function snapLabel(type) {
  const map = {
    grid: 'сетка',
    pin: 'вывод',
    endpoint: 'конец',
    midpoint: 'середина',
    center: 'центр',
    intersection: 'пересечение',
  };
  return map[type] || type;
}
</script>

<style scoped>
.sym-editor {
  display: flex;
  flex-direction: column;
  width: 100vw;
  height: 100vh;
  max-width: 100vw;
  max-height: 100vh;
  overflow: hidden;
}

.sym-editor__header {
  display: flex;
  align-items: center;
  gap: 4px;
  flex-wrap: wrap;
  padding: 6px 10px;
  border-bottom: 1px solid #e2e8f0;
  background: #f8fafc;
}

.sym-editor--dark .sym-editor__header {
  background: #27272a;
  border-color: #3f3f46;
}

.sym-editor__title {
  display: flex;
  align-items: center;
  gap: 8px;
  font-size: 14px;
  font-weight: 700;
  max-width: 40vw;
}

.sym-editor__body {
  flex: 1;
  display: flex;
  min-height: 0;
}

.sym-editor__tools {
  width: 54px;
  display: flex;
  flex-direction: column;
  gap: 4px;
  padding: 6px;
  border-right: 1px solid #e2e8f0;
  background: #f8fafc;
  overflow-y: auto;
}

.sym-editor--dark .sym-editor__tools {
  background: #27272a;
  border-color: #3f3f46;
}

.sym-tool {
  width: 100%;
}

.sym-editor__canvas {
  position: relative;
  flex: 1;
  min-width: 0;
  overflow: hidden;
  background: #ffffff;
}

.sym-editor--dark .sym-editor__canvas {
  background: #1b1b1d;
}

.sym-editor__canvas :deep(.symbol-editor-canvas) {
  display: block;
  touch-action: none;
  outline: none;
}

.sym-text-input {
  position: absolute;
  z-index: 5;
  width: 160px;
  background: #ffffff;
}

.sym-editor__props {
  width: 330px;
  flex-shrink: 0;
  padding: 8px;
  border-left: 1px solid #e2e8f0;
  overflow-y: auto;
  background: #fbfdff;
}

.sym-editor--dark .sym-editor__props {
  background: #232326;
  border-color: #3f3f46;
}

.prop-section {
  margin-bottom: 12px;
  padding-bottom: 8px;
  border-bottom: 1px solid #e8eef5;
}

.sym-editor--dark .prop-section {
  border-color: #3a3a40;
}

.prop-title {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 6px;
  margin-bottom: 6px;
  font-size: 11px;
  font-weight: 700;
  text-transform: uppercase;
  letter-spacing: 0.04em;
  color: #64748b;
}

.prop-row {
  display: flex;
  align-items: center;
  gap: 6px;
  margin-bottom: 6px;
}

.prop-row > * {
  flex: 1;
}

.prop-grid {
  display: grid;
  gap: 6px;
  margin-bottom: 6px;
}

.prop-grid--2 {
  grid-template-columns: 1fr 1fr;
}

.prop-grid--4 {
  grid-template-columns: 1fr 1fr;
}

.prop-span-2 {
  grid-column: span 2;
}

.prop-mono {
  font-size: 11px;
  color: #64748b;
  font-family: monospace;
}

.prop-mono--inline {
  display: flex;
  align-items: center;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.prop-hint {
  font-size: 11px;
  color: #94a3b8;
  line-height: 1.4;
}

.prop-error {
  margin-bottom: 6px;
  font-size: 11px;
  color: #dc2626;
}

.prop-actions {
  display: flex;
  gap: 6px;
  flex-wrap: wrap;
  margin-top: 8px;
}

.pin-row {
  padding: 6px;
  margin-bottom: 6px;
  border: 1px solid #e2e8f0;
  border-radius: 6px;
  background: #ffffff;
}

.sym-editor--dark .pin-row {
  background: #2b2b2f;
  border-color: #3f3f46;
}

.pin-row--sel {
  border-color: #f59e0b;
  box-shadow: 0 0 0 1px rgba(245, 158, 11, 0.35);
}

.pin-row__head {
  display: flex;
  align-items: center;
  gap: 4px;
  margin-bottom: 4px;
}

.pin-row__name {
  flex: 1;
}

.sym-editor__status {
  display: flex;
  align-items: center;
  gap: 14px;
  padding: 4px 12px;
  border-top: 1px solid #e2e8f0;
  background: #f8fafc;
  font-size: 11px;
  color: #475569;
  flex-wrap: wrap;
}

.sym-editor--dark .sym-editor__status {
  background: #27272a;
  border-color: #3f3f46;
  color: #cbd5e1;
}

.sym-editor__snap {
  color: #b45309;
  font-weight: 600;
}

.sym-editor__hint {
  color: #94a3b8;
}

@media (max-width: 900px) {
  .sym-editor__props {
    width: 280px;
  }
}
</style>
>
>
