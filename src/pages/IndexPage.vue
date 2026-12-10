<template>
  <div class="cad-app" :class="{ 'theme-dark': isDarkTheme }">
    <MenuBar class="area-menubar" :dark="isDarkTheme" :show-grid="showGrid" :snap-enabled="snapEnabled" :tool="currentTool"
      :selection-count="selectedShapes.length" :can-undo="canUndo" :can-redo="canRedo" :show-wire-labels="wireNumbering.settings.showLabels"
      @new="newProject" @import="importFile" @save="saveProject()" @export-json="exportJSON" @export-svg="exportSVG" @export-png="exportPNG"
      @undo="undo" @redo="redo" @copy="copySelected" @paste="pasteClipboard" @duplicate="duplicateSelected" @select-all="selectAll"
      @delete="deleteSelected" @toggle-grid="toggleGrid" @toggle-snap="toggleSnap" @toggle-dark="toggleDark" @zoom-in="zoomBy(1.2)"
      @zoom-out="zoomBy(1 / 1.2)" @zoom-fit="zoomFit" @show-components="showComponents" @show-layers="showLayers" @tool="setTool"
      @rotate="rotateSelected" @group="groupSelected" @ungroup="ungroupSelected" @align="alignSelected" @distribute="distributeSelected"
      @settings="settingsOpen = true" @create-component="openCreateComponent" @help="helpOpen = true" @about="aboutOpen = true"
      @wire-numbering="applyQuickWireNumbering" @wire-table="openWireTable" @renumber-selected="renumberSelected"
      @clear-wire-numbers="clearNumbersSelected" @toggle-wire-labels="toggleWireLabels" @merge-common-node="mergeSelectedIntoCommonNode"
      @split-common-node="splitSelectedCommonNode" @device-table="openDeviceTable" @device-create="openCreateDeviceFromMenu"
      @device-create-template="onCreateDeviceTemplate" @device-rename-selected="onRenameSelectedDevices" @device-select-all-parts="onSelectAllParts"
      @device-numbering="applyQuickDeviceNumbering" />

    <ToolbarPanel class="area-toolbar" :tool="currentTool" :dark="isDarkTheme" :stroke="currentStroke" :stroke-width="currentStrokeWidth"
      :fill="currentFill" :can-undo="canUndo" :can-redo="canRedo" :selection-count="selectedShapes.length" :zoom="Math.round(scale * 100)"
      :show-grid="showGrid" :snap-enabled="snapEnabled" :show-wire-labels="wireNumbering.settings.showLabels"
      :show-device-labels="deviceNumbering.settings.showLabels" @tool="setTool" @update:stroke="currentStroke = $event"
      @update:strokeWidth="currentStrokeWidth = $event" @update:fill="currentFill = $event" @undo="undo" @redo="redo" @rotate="rotateSelected"
      @duplicate="duplicateSelected" @delete="deleteSelected" @zoom-in="zoomBy(1.2)" @zoom-out="zoomBy(1 / 1.2)" @zoom-fit="zoomFit"
      @toggle-grid="toggleGrid" @toggle-snap="toggleSnap" @toggle-dark="toggleDark" @align="alignSelected" @distribute="distributeSelected"
      @group="groupSelected" @ungroup="ungroupSelected" @settings="settingsOpen = true" @wire-numbering="applyQuickWireNumbering"
      @wire-table="openWireTable" @toggle-wire-labels="toggleWireLabels" @device-table="openDeviceTable" @device-numbering="applyQuickDeviceNumbering"
      @toggle-device-labels="toggleDeviceLabels" />
    <div class="workspace">
      <q-splitter v-model="splitLeft" :limits="[18, 78]" :dark="isDarkTheme" class="workspace-splitter">
        <template v-slot:before>
          <q-tabs v-model="leftTab" dense align="left" no-caps class="left-tabs" :dark="isDarkTheme" active-color="primary" indicator-color="primary">
            <q-tab name="library" label="Библиотека" />
            <q-tab name="layers" label="Слои" />
          </q-tabs>
          <q-tab-panels v-model="leftTab" animated class="bottom-panels">
            <q-tab-panel name="library" class="q-pa-none">
              <ComponentPalette :dark="isDarkTheme" :version="libraryVersion" @place="startPlaceComponent" @edit="openEditComponent"
                @delete="onDeleteComponent" @create="openCreateComponent" @create-device-template="onCreateDeviceTemplate"
                @edit-device-template="onEditDeviceTemplate" @delete-device-template="onDeleteDeviceTemplate" />
            </q-tab-panel>
            <q-tab-panel name="layers" class="q-pa-none">
              <LayerPanel :layers="layers" :groups="groups" :active-layer-id="activeLayerId" :selected-ids="selectedShapes.map((s) => s.id)"
                :selected-component-ids="syncedComponentTableSelectedIds" :dark="isDarkTheme" @select-layer="selectLayer" @toggle-visible="toggleLayerVisibility"
                @toggle-lock="toggleLayerLock" @add="addLayer" @remove="removeLayer" @rename="renameLayer" @select-element="selectElementById"
                @select-group="selectGroupById" @delete-element="deleteElementById" @toggle-element-visible="toggleElementVisibility"
                @toggle-element-lock="toggleElementLock" @update:selected-component-ids="syncedComponentTableSelectedIds = $event"
                @select-components="selectComponentsByIds" />
            </q-tab-panel>
          </q-tab-panels>
        </template>
        <template v-slot:after>
          <main class="canvas-main">
            <q-splitter v-model="splitRight" :limits="[45, 88]" :dark="isDarkTheme" class="workspace-splitter">
              <template v-slot:before>
                <div class="area-canvas-wrap">
                  <q-splitter v-model="splitBottom" horizontal :limits="[10, 70]" :dark="isDarkTheme" class="canvas-splitter">
                    <template v-slot:before>
                      <div class="area-canvas">
                        <canvas ref="mainCanvas" class="main-canvas" @mousedown="onCanvasMouseDown" @mousemove="onCanvasMouseMove"
                          @mouseup="onCanvasMouseUp" @mouseleave="onCanvasMouseLeave" @wheel.prevent="onWheel" @dblclick="onDoubleClick"
                          @dragover="onDragOver" @drop="onDrop" tabindex="0"></canvas>
                        <div v-if="!totalShapes" class="canvas-hint">
                          <q-icon name="architecture" size="36px" />
                          <div class="hint-title">Пустой холст</div>
                          <div class="hint-text">
                            Выберите компонент в палитре (двойной клик) и кликните на холсте.<br>
                            Провод: инструмент «Провод» — клик по терминалу/точке, затем клик по цели.<br>
                            Маршрут строится ортогонально и автоматически обходит компоненты.<br>
                            Тяните сегмент провода мышью — соседние сегменты подстраиваются.<br>
                            Тяните за угол — двигаются два примыкающих сегмента.<br>
                            Т-стыки образуют автоматические узлы (точки).
                          </div>
                        </div>
                      </div>
                    </template>
                    <template v-slot:after>
                      <div class="area-bottom">
                        <q-tabs ref="bottomTabsRef" v-model="bottomTab" dense align="left" no-caps class="bottom-tabs" :dark="isDarkTheme"
                          active-color="primary" indicator-color="primary">
                          <q-tab name="devices" label="Таблица аппаратов" />
                          <q-tab name="parts" label="Части аппаратов" />
                          <q-tab name="wires" label="Таблица проводов" />
                        </q-tabs>
                        <q-separator />
                        <div class="bottom-panels-wrap">
                          <q-tab-panels v-model="bottomTab" animated class="bottom-panels">
                             <q-tab-panel name="devices" class="q-pa-none">
                                <DeviceTablePanel :dark="isDarkTheme" :devices="devices" :device-instances="getDeviceInstances"
                                  :selected-device-ids="syncedDeviceTableSelectedIds" @create-device="onDeviceTableCreate"
                                  @delete-selected="onDeleteSelectedDevices" @delete-single="onDeleteDeviceById" @rename="onDeviceRename"
                                  @select-parts="onSelectDevicePartsById" @focus-device="onFocusDevice" @select-devices="selectDevicesByIds"
                                  @update:selected-device-ids="syncedDeviceTableSelectedIds = $event" @export-csv="exportDeviceTableCSV" />
                             </q-tab-panel>
                             <q-tab-panel name="parts" class="q-pa-none">
                               <PartTablePanel :dark="isDarkTheme" :devices="devices" :device-instances="getDeviceInstances"
                                 :all-shapes="allShapesForParts" :selected-part-ids="syncedPartTableSelectedIds"
                                 @select-all-parts="onSelectAllPartsTable" @focus-selected="onFocusSelectedParts"
                                 @focus-instance="onFocusPartInstance" @select-device-parts="onSelectDevicePartsById"
                                 @update:selected-part-ids="syncedPartTableSelectedIds = $event" />
                             </q-tab-panel>
                             <q-tab-panel name="wires" class="q-pa-none">
                              <WireTablePanel :dark="isDarkTheme" :groups="wireTableData.groups" :columns="wireTableData.columns"
                                :stats="wireTableData.stats" :table-state="wireNumbering.table" :common-nodes="wireNumbering.commonNodes"
                                :selected-ids="syncedWireTableSelectedIds" @update:selected-ids="syncedWireTableSelectedIds = $event"
                                @update:table-state="onTableStateUpdate" @update-number="onTableNumberUpdate" @update-field="onTableFieldUpdate"
                                @toggle-lock="onTableToggleLock" @clear="onTableClearNumbers" @renumber="onTableRenumber"
                                @merge="onTableMergeCommonNode" @split="onTableSplitCommonNode" @focus-wire="focusWire"
                                @select-wires="selectWiresByIds" @export-csv="exportWireTableCSV" />
                            </q-tab-panel>
                          </q-tab-panels>
                        </div>
                      </div>
                    </template>
                  </q-splitter>
                </div>
              </template>

              <template v-slot:after>
                <PropertiesPanel :shape="selectedShape" :dark="isDarkTheme" :selection-count="selectedShapes.length" :device="selectedDevice"
                  :device-template="selectedDeviceTemplate" :device-instances="selectedDeviceInstances" :wire-numbering="wireNumbering"
                  :net-info="selectedWireNet" :common-node="selectedCommonNode" :wp-selected-index="waypointSubSelected?.waypointIndex"
                  @update="onShapeUpdate" @delete="deleteSelected" @duplicate="duplicateSelected" @bring-front="bringToFront" @send-back="sendToBack"
                  @edit-symbol="openEditComponent" @update-device="onDeviceUpdate" @delete-device="onDeleteDevice" @add-part="onAddPartRequested"
                  @select-device-parts="onSelectDeviceParts" @assign-number="onAssignNumber" @clear-number="onClearNumber"
                  @toggle-number-lock="onToggleNumberLock" @open-wire-table="openWireTable" @wp-highlight="highlightWaypoint" />
              </template>
            </q-splitter>
          </main>
        </template>
      </q-splitter>

    </div>

    <StatusBar class="area-status" :dark="isDarkTheme" :cursor="cursorWorld" :tool="currentTool" :zoom="scale" :mm-per-px="mmPerPx"
      :grid-step="gridStep" :snap-step="snapStep" :selection-count="selectedShapes.length" :total-shapes="totalShapes" :snapped="snapInfo.snapped"
      :snap-type="snapInfo.type" :pending-wire="pendingWireActive" />

    <ComponentEditorDialog v-model="editorOpen" :mode="editorMode" :component-data="editorData" :builtin-type="editorBuiltinType"
      :can-reset="editorCanReset" :dark="isDarkTheme" @save="onEditorSave" @reset="onEditorReset" />

    <DeviceDialog v-model="deviceDialogOpen" :mode="deviceDialogMode" :initial="deviceDraft" :dark="isDarkTheme" @save="onDeviceDialogSave"
      @cancel="onDeviceDialogCancel" />

    <DeviceTemplateDialog v-model="deviceTemplateDialogOpen" :template-id="editingDeviceTemplateId" :dark="isDarkTheme"
      @saved="onDeviceTemplateSaved" />

    <AddPartDialog v-model="addPartDialogOpen" :device="addPartDevice" :template="addPartTemplate" :instances="addPartInstances" :dark="isDarkTheme"
      @add="onAddPartChosen" />



    <q-dialog v-model="numberEditOpen">
      <q-card :dark="isDarkTheme" style="min-width: 320px">
        <q-card-section>
          <div class="text-h6">Номер провода</div>
        </q-card-section>
        <q-card-section>
          <q-input :dark="isDarkTheme" v-model="numberEditValue" outlined dense autofocus label="Номер" @keyup.enter="confirmNumberEdit" />
        </q-card-section>
        <q-card-actions align="right">
          <q-btn flat label="Отмена" @click="numberEditOpen = false" />
          <q-btn color="primary" label="OK" @click="confirmNumberEdit" />
        </q-card-actions>
      </q-card>
    </q-dialog>

    <q-dialog v-model="textDialog">
      <q-card :dark="isDarkTheme" style="min-width: 340px">
        <q-card-section>
          <div class="text-h6">Ввод текста</div>
        </q-card-section>
        <q-card-section>
          <q-input :dark="isDarkTheme" v-model="textValue" outlined autofocus type="textarea" label="Текст" @keyup.ctrl.enter="confirmText" />
        </q-card-section>
        <q-card-actions align="right">
          <q-btn flat label="Отмена" @click="textDialog = false" />
          <q-btn color="primary" label="OK" @click="confirmText" />
        </q-card-actions>
      </q-card>
    </q-dialog>

    <q-dialog v-model="settingsOpen">
      <q-card :dark="isDarkTheme" style="min-width: 380px; max-width: 94vw">
        <q-card-section>
          <div class="text-h6">Сетка и привязка</div>
          <div class="text-caption text-grey">Настройки как в КОМПАС: отдельные шаги сетки и привязки</div>
        </q-card-section>
        <q-card-section class="settings-grid">
          <q-input :dark="isDarkTheme" dense outlined type="number" min="2" step="5" label="Шаг сетки, px" v-model.number="gridStep" />
          <q-input :dark="isDarkTheme" dense outlined type="number" min="1" step="1" label="Шаг привязки, px" v-model.number="snapStep" />
          <q-input :dark="isDarkTheme" dense outlined type="number" min="1" step="1" label="Радиус привязки, px" v-model.number="snapDistance" />
          <q-toggle :dark="isDarkTheme" v-model="showGrid" label="Показывать сетку" />
          <q-toggle :dark="isDarkTheme" v-model="snapEnabled" label="Привязка включена" />
          <q-toggle :dark="isDarkTheme" v-model="snapToGrid" label="К сетке" :disable="!snapEnabled" />
          <q-toggle :dark="isDarkTheme" v-model="snapToEndpoints" label="К концам и терминалам" :disable="!snapEnabled" />
          <q-toggle :dark="isDarkTheme" v-model="snapToCenter" label="К центрам" :disable="!snapEnabled" />
          <q-toggle :dark="isDarkTheme" v-model="snapToMidpoint" label="К серединам" :disable="!snapEnabled" />
          <q-toggle :dark="isDarkTheme" v-model="snapToIntersection" label="К пересечениям" :disable="!snapEnabled" />
        </q-card-section>
        <q-card-actions align="right">
          <q-btn flat label="Закрыть" v-close-popup />
        </q-card-actions>
      </q-card>
    </q-dialog>

    <q-dialog v-model="helpOpen">
      <q-card :dark="isDarkTheme" style="min-width: 440px; max-width: 94vw">
        <q-card-section>
          <div class="text-h6">Горячие клавиши</div>
        </q-card-section>
        <q-card-section class="help-grid">
          <span><b>V</b> — выделение</span>
          <span><b>L</b> — линия</span>
          <span><b>R</b> — прямоугольник</span>
          <span><b>C</b> — круг</span>
          <span><b>E</b> — эллипс</span>
          <span><b>T</b> — текст</span>
          <span><b>P</b> — ломаная</span>
          <span><b>W</b> — провод (ортогональная прокладка)</span>
          <span><b>Клик при прокладке</b> — зафиксировать вершину</span>
          <span><b>Клик по терминалу/проводу</b> — завершить провод</span>
          <span><b>Пробел / Shift</b> — сменить направление сегмента</span>
          <span><b>Enter</b> — завершить прокладку, <b>Esc</b> — отмена</span>
          <span><b>Двойной клик по проводу</b> — добавить точку изгиба</span>
          <span><b>Delete</b> — удалить точку изгиба (или выделенный объект)</span>
          <span><b>Клик по проводу (режим V)</b> — создать узел</span>
          <span><b>Правый клик на проводе</b> — меню действий</span>
          <span><b>Alt+перетаскивание</b> — копия фигуры</span>
          <span><b>Shift+R</b> — повернуть</span>
          <span><b>Delete</b> — удалить</span>
          <span><b>Esc</b> — отмена</span>
          <span><b>Ctrl+Z</b> — отменить</span>
          <span><b>Ctrl+Shift+Z</b> — повторить</span>
          <span><b>Ctrl+C / V</b> — копировать/вставить</span>
          <span><b>Ctrl+D</b> — дублировать</span>
          <span><b>Ctrl+A</b> — выделить всё</span>
          <span><b>Ctrl+G</b> — группировать</span>
          <span><b>Ctrl+N / O / S</b> — новый/открыть/сохранить</span>
          <span><b>Колесо</b> — масштаб</span>
          <span><b>Средняя кнопка</b> — панорамирование</span>
          <span><b>Shift</b> — фиксация по осям</span>
          <span><b>Двойной клик</b> в палитре — размещение</span>
        </q-card-section>
        <q-card-actions align="right"><q-btn flat label="Закрыть" v-close-popup /></q-card-actions>
      </q-card>
    </q-dialog>

    <!-- Контекстное меню холста -->
    <q-menu context-menu auto-close class="canvas-context-menu" @before-show="onContextMenuShow">
      <q-list dense style="min-width: 240px; max-height: 70vh; overflow-y: auto">
        <!-- Инструменты -->
        <q-item-label header>Инструменты</q-item-label>
        <q-item clickable v-close-popup @click="setTool('select')">
          <q-item-section avatar>
            <q-icon name="select_all" />
          </q-item-section>
          <q-item-section>Выделение (V)</q-item-section>
        </q-item>
        <q-item clickable v-close-popup @click="setTool('wire')">
          <q-item-section avatar>
            <q-icon name="cable" />
          </q-item-section>
          <q-item-section>Провод (W)</q-item-section>
        </q-item>
        <q-item clickable v-close-popup @click="setTool('line')">
          <q-item-section avatar>
            <q-icon name="linear_scale" />
          </q-item-section>
          <q-item-section>Линия (L)</q-item-section>
        </q-item>
        <q-item clickable v-close-popup @click="setTool('rect')">
          <q-item-section avatar>
            <q-icon name="crop_square" />
          </q-item-section>
          <q-item-section>Прямоугольник (R)</q-item-section>
        </q-item>
        <q-item clickable v-close-popup @click="setTool('circle')">
          <q-item-section avatar>
            <q-icon name="circle" />
          </q-item-section>
          <q-item-section>Круг (C)</q-item-section>
        </q-item>
        <q-item clickable v-close-popup @click="setTool('text')">
          <q-item-section avatar>
            <q-icon name="text_fields" />
          </q-item-section>
          <q-item-section>Текст (T)</q-item-section>
        </q-item>

        <!-- Вид -->
        <q-item-label header>Вид</q-item-label>
        <q-item clickable v-close-popup @click="zoomBy(1.2)">
          <q-item-section avatar>
            <q-icon name="zoom_in" />
          </q-item-section>
          <q-item-section>Приблизить</q-item-section>
        </q-item>
        <q-item clickable v-close-popup @click="zoomBy(1 / 1.2)">
          <q-item-section avatar>
            <q-icon name="zoom_out" />
          </q-item-section>
          <q-item-section>Отдалить</q-item-section>
        </q-item>
        <q-item clickable v-close-popup @click="zoomFit">
          <q-item-section avatar>
            <q-icon name="fit_screen" />
          </q-item-section>
          <q-item-section>Показать всё</q-item-section>
        </q-item>
        <q-item clickable v-close-popup @click="toggleGrid">
          <q-item-section avatar>
            <q-icon :name="showGrid ? 'grid_on' : 'grid_off'" />
          </q-item-section>
          <q-item-section>Сетка: {{ showGrid ? 'вкл' : 'выкл' }}</q-item-section>
        </q-item>

        <q-separator />

        <!-- Выделение -->
        <q-item clickable v-close-popup @click="setSelection([])">
          <q-item-section avatar>
            <q-icon name="do_not_disturb" />
          </q-item-section>
          <q-item-section>Снять выделение</q-item-section>
        </q-item>
      </q-list>
    </q-menu>

    <q-dialog v-model="aboutOpen">
      <q-card :dark="isDarkTheme" style="min-width: 360px; max-width: 94vw">
        <q-card-section>
          <div class="text-h6">Редактор электрических схем</div>
          <div class="text-caption text-grey q-mt-sm">
            CAD-редактор с библиотекой электрических компонентов, созданием собственных символов,
            ортогональными проводами, слоями, привязками и экспортом в SVG/PNG/JSON.
          </div>
        </q-card-section>
        <q-card-actions align="right"><q-btn flat label="Закрыть" v-close-popup /></q-card-actions>
      </q-card>
    </q-dialog>
  </div>
</template>

<script setup>
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue';
import { Notify } from 'quasar';

import MenuBar from 'components/MenuBar.vue';
import ToolbarPanel from 'components/ToolbarPanel.vue';
import ComponentPalette from 'components/ComponentPalette.vue';
import LayerPanel from 'components/LayerPanel.vue';
import PropertiesPanel from 'components/PropertiesPanel.vue';
import StatusBar from 'components/StatusBar.vue';
import ComponentEditorDialog from 'components/ComponentEditorDialog.vue';
import DeviceDialog from 'components/DeviceDialog.vue';
import DeviceTemplateDialog from 'components/DeviceTemplateDialog.vue';
import AddPartDialog from 'components/AddPartDialog.vue';

import { CanvasRenderer } from './CanvasRenderer.js';
import { InteractionManager } from './InteractionManager.js';
import { LayerManager } from './LayerManager.js';
import { EndpointSnapper } from './EndpointSnapper.js';
import { GroupManager } from './GroupManager.js';
import { AlignManager } from './AlignManager.js';
import { ExportManager } from './ExportManager.js';
import { HistoryManager } from './HistoryManager.js';
import { buildWireGraph, applyGraphToWires, applyWireFullNumber } from './WireGraph.js';
import { routeOrthogonal } from './OrthogonalRouter.js';
import {
  createWireNumberingState,
  normalizeSettings,
  numberWires,
} from './WireNumbering.js';
import {
  createDeviceNumberingState,
  normalizeDeviceSettings,
  markDevices,
} from './DeviceNumbering.js';
import { buildWireTable, filterRows, sortRows, groupRows, collectNetPrefixes } from './WireTable.js';
import { computeWorldLabelAnchors } from './WireLabelLayout.js';


import WireTablePanel from 'components/WireTablePanel.vue';
import DeviceTablePanel from 'components/DeviceTablePanel.vue';
import PartTablePanel from 'components/PartTablePanel.vue';
import {
  ComponentShape,
  WireShape,
  createShapeFromJSON,
  resetShapeIdCounter,
  setWireResolver,
  setDeviceResolver,
  setWireSegmentsResolver,
} from './ShapeLibrary.js';
import {
  initComponentLibrary,
  getDefinition,
  createCustomComponent,
  updateCustomComponent,
  deleteCustomComponent,
  saveBuiltinOverride,
  resetBuiltinOverride,
  getLibrarySnapshot,
  restoreLibrarySnapshot,
  nextLabelFor,
  subscribeLibrary,
} from './ComponentLibrary.js';
import {
  initDeviceLibrary,
  getDeviceTemplate,
  getDeviceTemplatePart,
  getDefaultDevicePart,
  getDeviceTemplatesSnapshot,
  restoreDeviceTemplatesSnapshot,
  deleteDeviceTemplate,
} from './DeviceLibrary.js';
import { DeviceManager, normalizeDevice } from './DeviceManager.js';
import { globalScale } from './GlobalScale.js';

document.title = 'Схемодельник';

// ===========================================================================
// Состояние
// ===========================================================================
const STORAGE_KEY = 'cad_editor_project_v2';

const mainCanvas = ref(null);
const isDarkTheme = ref(false);
const showGrid = ref(true);
const snapEnabled = ref(true);
const snapToGrid = ref(true);
const snapToEndpoints = ref(true);
const snapToMidpoint = ref(true);
const snapToCenter = ref(true);
const snapToIntersection = ref(true);
const snapDistance = ref(10);
const gridStep = ref(50);
const snapStep = ref(10);
const mmPerPx = ref(2);

const currentStroke = ref('#0f172a');
const currentFill = ref('none');
const currentStrokeWidth = ref(2);
const fontSize = ref(20);
const currentTool = ref('select');
const leftTab = ref('library');

const scale = ref(1);
const panX = ref(0);
const panY = ref(0);

const layers = ref([makeLayer('layer_1', 'Слой 1')]);
const activeLayerId = ref('layer_1');
const groups = ref([]);
const devices = ref([]);
const deviceManager = new DeviceManager(devices);
const selectedShapes = ref([]);
const cursorWorld = ref({ x: 0, y: 0 });
const snapInfo = ref({ snapped: false, type: null });
const libraryVersion = ref(0);
const pendingWireActive = ref(false);

// Состояние resize левой панели
let leftResizeDragging = false;
let leftResizeStartX = 0;
let leftResizeStartWidth = 0;

// Подсистема нумерации проводов
const wireNumbering = ref(createWireNumberingState());

// Подсистема маркировки аппаратов
const deviceNumbering = ref(createDeviceNumberingState());

// Вкладки нижней панели: таблицы аппаратов / проводов
const bottomTab = ref('devices');
const bottomTabsRef = ref(null);
const tableSelectedIds = ref([]);

// Синхронизированное выделение для таблицы проводов:
// при изменении selectedShapes → обновляем tableSelectedIds (только провода)
const syncedWireTableSelectedIds = computed({
  get: () => tableSelectedIds.value,
  set: (value) => {
    tableSelectedIds.value = value;
    // Обновляем выделение на холсте
    const list = (value || [])
      .map((id) => layerManager.getShapeById(id))
      .filter((s) => s && s.type === 'wire');
    setSelection(list);
  },
});

// Наблюдатель: выделение на холсте → таблица проводов (только провода)
let _syncingSelection = false;
watch(selectedShapes, () => {
  if (_syncingSelection) return;
  _syncingSelection = true;
  const wireIds = selectedShapes.value
    .filter((s) => s.type === 'wire')
    .map((s) => s.id);
  tableSelectedIds.value = wireIds;
  setTimeout(() => { _syncingSelection = false; }, 0);
}, { deep: false });

// ===========================================================================
// Синхронизация выделения компонентов (shape-level) между холстом и таблицей слоёв
// ===========================================================================
const tableSelectedComponentIds = ref([]);

const syncedComponentTableSelectedIds = computed({
  get: () => tableSelectedComponentIds.value,
  set: (value) => {
    tableSelectedComponentIds.value = value;
    // Обновляем выделение на холсте
    const list = (value || [])
      .map((id) => layerManager.getShapeById(id))
      .filter((s) => s && s.type === 'component');
    setSelection(list);
  },
});

// Наблюдатель: выделение на холсте → таблица компонентов (в слое)
let _syncingComponentSelection = false;
watch(selectedShapes, () => {
  if (_syncingComponentSelection) return;
  _syncingComponentSelection = true;
  const compIds = selectedShapes.value
    .filter((s) => s.type === 'component')
    .map((s) => s.id);
  tableSelectedComponentIds.value = compIds;
  setTimeout(() => { _syncingComponentSelection = false; }, 0);
}, { deep: false });

function selectComponentsByIds(ids) {
  const list = (ids || [])
    .map((id) => layerManager.getShapeById(id))
    .filter((s) => s && s.type === 'component');
  setSelection(list);
}

// Наблюдатель: выделение на холсте → таблица аппаратов
const tableSelectedDeviceIds = ref([]);

// === Таблица частей аппаратов ===
const tableSelectedPartIds = ref([]);

const syncedPartTableSelectedIds = computed({
  get: () => tableSelectedPartIds.value,
  set: (value) => {
    tableSelectedPartIds.value = value;
    // Обновляем выделение на холсте
    const list = (value || [])
      .map((id) => layerManager.getShapeById(id))
      .filter((s) => s && s.type === 'component');
    setSelection(list);
  },
});

let _syncingPartSelection = false;
watch(selectedShapes, () => {
  if (_syncingPartSelection) return;
  _syncingPartSelection = true;
  const partIds = selectedShapes.value
    .filter((s) => s.type === 'component' && s.deviceId && s.partId)
    .map((s) => s.id);
  tableSelectedPartIds.value = partIds;
  setTimeout(() => { _syncingPartSelection = false; }, 0);
}, { deep: false });

const syncedDeviceTableSelectedIds = computed({
  get: () => tableSelectedDeviceIds.value,
  set: (value) => {
    tableSelectedDeviceIds.value = value;
    // Обновляем выделение на холсте
    const deviceIds = new Set(value || []);
    if (!deviceIds.size) {
      setSelection([]);
      return;
    }
    const list = layerManager
      .getAllShapes()
      .filter((s) => s && s.type === 'component' && deviceIds.has(s.deviceId));
    setSelection(list);
  },
});

let _syncingDeviceSelection = false;
watch(selectedShapes, () => {
  if (_syncingDeviceSelection) return;
  _syncingDeviceSelection = true;
  const deviceIds = [...new Set(
    selectedShapes.value.filter((s) => s?.deviceId).map((s) => s.deviceId)
  )];
  tableSelectedDeviceIds.value = deviceIds;
  setTimeout(() => { _syncingDeviceSelection = false; }, 0);
}, { deep: false });

// q-tabs внутри панели q-splitter при монтировании получает нулевую ширину
// и рисует пустую полосу. Форсируем пересчёт раскладки вкладок после layout.
function refreshBottomTabs() {
  bottomTabsRef.value?.updateLayout?.();
}

function openWireTable() {
  bottomTab.value = 'wires';
  nextTick(refreshBottomTabs);
}

function openDeviceTable() {
  bottomTab.value = 'devices';
  nextTick(refreshBottomTabs);
}
const numberEditOpen = ref(false);
const numberEditValue = ref('');
const numberEditWireId = ref(null);

const canUndo = ref(false);
const canRedo = ref(false);

const textDialog = ref(false);
const textValue = ref('');
const settingsOpen = ref(false);
const helpOpen = ref(false);
const aboutOpen = ref(false);

// Состояние подменю контекстного меню
const submenuOpen = ref({
  basic: false,
  sources: false,
  power: false,
  control: false,
});

// Подвижные панели (q-splitter), положение запоминается в localStorage
const LAYOUT_KEY = 'cad_editor_layout_v1';
const splitLeft = ref(18);
const splitRight = ref(78);
const splitBottom = ref(20);
if (typeof window !== 'undefined') {
  try {
    const rawLayout = localStorage.getItem(LAYOUT_KEY);
    if (rawLayout) {
      const layout = JSON.parse(rawLayout);
      const left = Number(layout.splitLeft);
      const right = Number(layout.splitRight);
      const bottom = Number(layout.splitBottom);
      if (Number.isFinite(left)) splitLeft.value = Math.min(45, Math.max(12, left));
      if (Number.isFinite(right)) splitRight.value = Math.min(88, Math.max(45, right));
      if (Number.isFinite(bottom)) splitBottom.value = Math.min(70, Math.max(10, bottom));
    }
  } catch (e) { /* ignore */ }
}

let textTarget = null;

const editorOpen = ref(false);
const editorMode = ref('create');
const editorData = ref(null);
const editorBuiltinType = ref('');
const editorCanReset = ref(false);

// Составные аппараты
const deviceDialogOpen = ref(false);
const deviceDialogMode = ref('create');
const deviceDraft = ref(null);
const deviceTemplateDialogOpen = ref(false);
const editingDeviceTemplateId = ref('');
const addPartDialogOpen = ref(false);
const addPartDeviceId = ref('');
let pendingDeviceTemplateId = null;
let pendingDevicePart = null;
let pendingDeviceCreate = null; // { templateId, bco, name, partId, x, y } — после диалога, ждёт клика на канвас

function makeLayer(id, name) {
  return { id, name, visible: true, locked: false, color: '#3f51b5', elements: [] };
}

// ===========================================================================
// Менеджеры
// ===========================================================================
initComponentLibrary();
initDeviceLibrary();
setDeviceResolver((deviceId) => deviceManager.getById(deviceId));

const layerManager = new LayerManager(layers, activeLayerId);
const groupManager = new GroupManager(groups);
const history = new HistoryManager(150);
const snapper = new EndpointSnapper(
  () => layerManager.getAllShapes(),
  () => ({
    gridStep: gridStep.value,
    snapDistance: snapDistance.value,
    snapToGrid: snapEnabled.value && snapToGrid.value,
    snapToEndpoints: snapEnabled.value && snapToEndpoints.value,
    snapToMidpoint: snapEnabled.value && snapToMidpoint.value,
    snapToCenter: snapEnabled.value && snapToCenter.value,
    snapToIntersection: snapEnabled.value && snapToIntersection.value,
  })
);
setWireResolver((shapeId) => layerManager.getShapeById(shapeId));
setWireSegmentsResolver((excludeWireId) => {
  const shapes = layerManager.getAllShapes();
  const segs = [];
  for (const s of shapes) {
    if (!s || s.type !== 'wire' || s.id === excludeWireId) continue;
    // Используем getAnchorPoints() вместо getPoints(), чтобы избежать рекурсии
    // (getPoints() → getRouteInfo() → getOtherWireSegments() → getPoints() → …)
    const anchors = typeof s.getAnchorPoints === 'function' ? s.getAnchorPoints() : [];
    for (let i = 0; i < anchors.length - 1; i++) segs.push({ a: anchors[i], b: anchors[i + 1] });
  }
  return segs;
});

let renderer = null;
let interaction = null;
let resizeObserver = null;
let autoSaveTimer = null;
let renderFrame = null;
let unsubscribeLibrary = null;

const selectedShape = computed(() => (selectedShapes.value.length === 1 ? selectedShapes.value[0] : null));
const totalShapes = computed(() => layers.value.reduce((sum, layer) => sum + layer.elements.length, 0));
const activeLayerName = computed(() => {
  const layer = layers.value.find((l) => l.id === activeLayerId.value);
  return layer ? layer.name : '';
});

const selectedWireNet = computed(() => {
  const wire = selectedShape.value;
  if (!wire || wire.type !== 'wire' || !wire.netId) return null;
  return wireNumbering.value.nets.find((n) => n.netId === wire.netId) || null;
});

const selectedCommonNode = computed(() => {
  const wire = selectedShape.value;
  if (!wire || wire.type !== 'wire' || !wire.commonNodeId) return null;
  return wireNumbering.value.commonNodes.find((n) => n.id === wire.commonNodeId) || null;
});

// ===========================================================================
// Менеджмент точек изгиба (waypoints)
// ===========================================================================
const waypointSubSelected = ref(null); // { shapeId, waypointIndex }

const selectedWireWaypoints = computed(() => {
  const wire = selectedShape.value;
  if (!wire || wire.type !== 'wire') return [];
  return wire.waypoints || [];
});

function highlightWaypoint(index) {
  const wire = selectedShape.value;
  if (!wire || wire.type !== 'wire') return;
  if (index != null && index >= 0 && index < (wire.waypoints?.length || 0)) {
    waypointSubSelected.value = { shapeId: wire.id, waypointIndex: index };
    renderer?.setWaypointHighlight({ shapeId: wire.id, waypointIndex: index });
  } else {
    waypointSubSelected.value = null;
    renderer?.setWaypointHighlight(null);
  }
  scheduleRender();
}

function addWaypointAt(index) {
  const wire = selectedShape.value;
  if (!wire || wire.type !== 'wire') return;
  pushHistory();
  const wps = wire.waypoints || [];
  const pos = wps[index] || midpointOnWire(wire);
  const wp = { x: pos?.point?.x || 0, y: pos?.point?.y || 0 };
  if (index != null && index >= 0 && index < wps.length) {
    // Вставка в конкретную позицию
    wps.splice(index, 0, wp);
  } else {
    // Добавление в конец
    wps.push(wp);
  }
  wire.waypoints = wps.map(normalizeWaypoint);
  wire.manualRoute = true;
  scheduleRender();
}

function removeWaypointAt(index) {
  const wire = selectedShape.value;
  if (!wire || wire.type !== 'wire') return;
  pushHistory();
  const removed = wire.removeWaypoint(index);
  if (removed) {
    wire.manualRoute = true;
    if (waypointSubSelected.value?.waypointIndex === index) {
      waypointSubSelected.value = null;
      renderer?.setWaypointHighlight(null);
    } else if (waypointSubSelected.value?.waypointIndex > index) {
      waypointSubSelected.value.waypointIndex--;
    }
    scheduleRender();
  }
}

function moveWaypoint(index, direction) {
  const wire = selectedShape.value;
  if (!wire || wire.type !== 'wire') return;
  const wps = wire.waypoints || [];
  const targetIndex = index + direction;
  if (targetIndex < 0 || targetIndex >= wps.length) return;
  pushHistory();
  [wps[index], wps[targetIndex]] = [wps[targetIndex], wps[index]];
  wire.waypoints = wps.map(normalizeWaypoint);
  wire.manualRoute = true;
  if (waypointSubSelected.value?.waypointIndex === index) {
    waypointSubSelected.value.waypointIndex = targetIndex;
    renderer?.setWaypointHighlight({ shapeId: wire.id, waypointIndex: targetIndex });
  } else if (waypointSubSelected.value?.waypointIndex === targetIndex) {
    waypointSubSelected.value.waypointIndex = index;
    renderer?.setWaypointHighlight({ shapeId: wire.id, waypointIndex: index });
  }
  scheduleRender();
}

function clearWaypointHighlight() {
  waypointSubSelected.value = null;
  renderer?.setWaypointHighlight(null);
}

// Централизованная таблица проводов (единый источник истины для номеров)
const wireTableData = computed(() => {
  const allShapes = layerManager.getAllShapes();
  const wires = allShapes.filter((s) => s.type === 'wire');
  const built = buildWireTable({
    wires,
    nets: wireNumbering.value.nets,
    commonNodes: wireNumbering.value.commonNodes,
    layers: layers.value,
    shapes: allShapes,
    settings: wireNumbering.value.settings,
    mmPerPx: mmPerPx.value,
  });
  const tableState = wireNumbering.value.table;
  const filtered = filterRows(built.rows, tableState);
  const sorted = sortRows(filtered, tableState.sort);
  const groups = groupRows(sorted, tableState.groupBy, wireNumbering.value.commonNodes, wireNumbering.value.nets);
  return {
    rows: sorted,
    allRows: built.rows,
    groups,
    stats: built.stats,
    columns: built.columns,
  };
});

const selectedDevice = computed(() => (
  selectedShape.value?.deviceId ? deviceManager.getById(selectedShape.value.deviceId) : null
));
const selectedDeviceTemplate = computed(() => (
  selectedDevice.value ? getDeviceTemplate(selectedDevice.value.templateId) : null
));
const selectedDeviceInstances = computed(() => (
  selectedDevice.value ? getDeviceInstances(selectedDevice.value.deviceId) : []
));

// Все фигуры канваса для таблицы частей
const allShapesForParts = computed(() => layerManager.getAllShapes());
const addPartDevice = computed(() => deviceManager.getById(addPartDeviceId.value));
const addPartTemplate = computed(() => (
  addPartDevice.value ? getDeviceTemplate(addPartDevice.value.templateId) : null
));
const addPartInstances = computed(() => (
  addPartDevice.value ? getDeviceInstances(addPartDevice.value.deviceId) : []
));

const renderOptions = {
  scale,
  panX,
  panY,
  showGrid,
  gridStep,
  darkTheme: isDarkTheme,
  wireNumbering,
  deviceNumbering,
};

const interactionOptions = {
  ...renderOptions,
  tool: currentTool,
  currentStroke,
  currentFill,
  currentStrokeWidth,
  fontSize,
};

// ===========================================================================
// Рендер и история
// ===========================================================================
function scheduleRender() {
  pendingWireActive.value = !!interaction?.pendingWire;
  if (renderFrame) return;
  renderFrame = requestAnimationFrame(() => {
    renderFrame = null;
    renderer?.draw();
  });
}

function notify(message, type = 'info') {
  Notify.create({ message, type, position: 'top', timeout: 1800 });
}

function serializeLayers() {
  return layers.value.map((layer) => ({
    id: layer.id,
    name: layer.name,
    visible: layer.visible,
    locked: layer.locked,
    color: layer.color,
    elements: layer.elements.map((shape) => shape.toJSON()),
  }));
}

function snapshot() {
  return JSON.stringify({
    layers: serializeLayers(),
    groups: groupManager.toJSON(),
    devices: deviceManager.toJSON(),
    activeLayerId: activeLayerId.value,
    wireNumbering: wireNumbering.value,
    deviceNumbering: deviceNumbering.value,
  });
}

function recomputeIds() {
  let maxId = 0;
  for (const layer of layers.value) {
    for (const shape of layer.elements) maxId = Math.max(maxId, Number(shape.id) || 0);
  }
  resetShapeIdCounter(maxId);
}

function updateHistoryFlags() {
  canUndo.value = history.canUndo();
  canRedo.value = history.canRedo();
}

function setSelection(shapes) {
  selectedShapes.value = Array.isArray(shapes) ? shapes : [];
  renderer?.setSelectedElements(selectedShapes.value);
  // Сброс подсветки точки изгиба при смене выделения
  clearWaypointHighlight();
  scheduleRender();
}

function applySnapshot(serialized) {
  if (!serialized) return;
  const data = JSON.parse(serialized);
  layers.value = (data.layers || []).map((layer) => ({
    id: layer.id,
    name: layer.name,
    visible: layer.visible !== false,
    locked: layer.locked === true,
    color: layer.color || '#3f51b5',
    elements: (layer.elements || []).map(createShapeFromJSON).filter(Boolean),
  }));
  if (!layers.value.length) layers.value = [makeLayer('layer_1', 'Слой 1')];
  groups.value = Array.isArray(data.groups) ? data.groups : [];
  devices.value = Array.isArray(data.devices) ? data.devices.map(normalizeDevice) : [];
  activeLayerId.value = data.activeLayerId || layers.value[0].id;
  wireNumbering.value = createWireNumberingState(data.wireNumbering || {});
  deviceNumbering.value = createDeviceNumberingState(data.deviceNumbering || {});
  recomputeIds();
  recomputeWireNets();
  setSelection([]);
  updateHistoryFlags();
  scheduleRender();
}

function pushHistory() {
  history.push(snapshot());
  updateHistoryFlags();
}

function undo() {
  const previous = history.undo(snapshot());
  if (!previous) {
    notify('Нечего отменять', 'warning');
    return;
  }
  applySnapshot(previous);
}

function redo() {
  const next = history.redo(snapshot());
  if (!next) {
    notify('Нечего повторять', 'warning');
    return;
  }
  applySnapshot(next);
}

// ===========================================================================
// Взаимодействие (deps)
// ===========================================================================
const interactionDeps = {
  layerManager,
  groupManager,
  snapper,
  getDefinition,
  onBeforeChange: () => pushHistory(),
  onChange: () => scheduleRender(),
  onSelectionChange: (shapes) => {
    selectedShapes.value = Array.isArray(shapes) ? shapes : [];
    // Сброс подсветки точки изгиба при смене выделения
    clearWaypointHighlight();
    scheduleRender();
  },
  onCursorMove: (world) => {
    cursorWorld.value = world;
  },
  onSnap: (info) => {
    snapInfo.value = info || { snapped: false, type: null };
  },
  onWaypointDrag: (shapeId, waypointIndex) => {
    highlightWaypoint(waypointIndex);
  },
  onWaypointDragEnd: () => {
    clearWaypointHighlight();
  },
  // Завершение перетаскивания — перестраиваем провода для всех перемещённых фигур
  onDragEnd: (allDragIds) => {
    // allDragIds содержит ВСЕ ID перемещённых фигур (из InteractionManager.dragIds)
    const ids = Array.isArray(allDragIds) ? allDragIds : [allDragIds];
    if (ids.length > 0) {
      updateWireRoutesForComponent(ids);
    }
    scheduleRender();
  },
  notify,
  requestText: (world, cb) => openTextDialog(cb),
  placeComponent,
  placeDevice,
  getDeviceTemplate,
  createWire,
  toggleSwitch,
  editText,
  editWireNumber: (wire) => openNumberEditDialog(wire),
  // Универсальная привязка для waypoints (единая система для всех объектов)
  snapToWorld: (world, excludeIds = []) => {
    const result = snapper.snap(world.x, world.y, excludeIds, scale.value);
    // Обновляем status bar
    if (result.snapped) {
      renderer?.setSnapPoint(result);
    } else {
      renderer?.setSnapPoint(null);
    }
    return result;
  },
  getGridStep: () => gridStep.value,
};

// ===========================================================================
// Компоненты
// ===========================================================================
function labelsForType(type) {
  const def = getDefinition(type);
  if (!def || !def.prefix) return [];
  return layerManager
    .getAllShapes()
    .filter((s) => s.type === 'component' && s.componentType === type)
    .map((s) => s.label)
    .filter(Boolean);
}

// ---------------------------------------------------------------------------
// Составные аппараты
// ---------------------------------------------------------------------------
function getDeviceInstances(deviceId) {
  if (!deviceId) return [];
  return layerManager
    .getAllShapes()
    .filter((s) => s.type === 'component' && s.deviceId === deviceId);
}

function createDevicePartInstance(device, part, x, y) {
  if (!device || !part) return null;
  const shape = new ComponentShape({
    componentType: part.ugoCode,
    x,
    y,
    label: device.bco,
    bco: device.bco,
    deviceId: device.deviceId,
    partId: part.partId,
    pinList: Array.isArray(part.activePins) ? part.activePins : [],
  });
  if (!layerManager.addShape(shape)) return null;
  return shape;
}

function syncDeviceToInstances(device) {
  if (!device) return;
  for (const shape of getDeviceInstances(device.deviceId)) {
    shape.bco = device.bco;
    shape.label = device.bco;
  }
}

function openCreateDeviceDialog(templateId, x, y, preselectedPartId) {
  const template = getDeviceTemplate(templateId);
  if (!template) return;
  const part = preselectedPartId
    ? template.parts?.find((p) => p.partId === preselectedPartId)
    : getDefaultDevicePart(template);
  deviceDraft.value = {
    templateId,
    bco: deviceManager.nextBco(template.defaultBcoPrefix),
    name: template.name,
    x,
    y,
    partId: part ? part.partId : '',
  };
  deviceDialogMode.value = 'create';
  deviceDialogOpen.value = true;
}

function onPlaceDevice(templateId) {
  const template = getDeviceTemplate(templateId);
  if (!template) return;
  const part = getDefaultDevicePart(template);
  if (!part) {
    notify('В шаблоне нет частей', 'warning');
    return;
  }
  pendingDevicePart = null;
  pendingDeviceTemplateId = templateId;
  interaction?.startComponentPlacement(part.ugoCode);
  leftTab.value = 'library';
}

// Размещение устройства на канвасе (из InteractionManager)
function placeDevice(templateId, partId, x, y) {
  openCreateDeviceDialog(templateId, x, y, partId);
}

// Начало размещения устройства (mousedown из палитры) — для ghost preview
function onPlaceDeviceStart(templateId) {
  const template = getDeviceTemplate(templateId);
  if (!template) return;
  const part = getDefaultDevicePart(template);
  if (!part) {
    notify('В шаблоне нет частей', 'warning');
    return;
  }
  leftTab.value = 'library';
  interaction?.startDevicePlacement(templateId, part.partId);
}

function onDeviceDialogCancel() {
  pendingDeviceCreate = null;
  deviceDraft.value = null;
  deviceDialogMode.value = 'create';
  interaction?.cancel();
}

function onDeviceDialogSave(payload = {}) {
  const draft = deviceDraft.value;
  if (!draft) return;

  // Режим выбора шаблона — переходим к заполнению БЦО
  if (deviceDialogMode.value === 'create-template-select' && payload.step === 'template-selected') {
    const template = getDeviceTemplate(payload.templateId);
    if (!template) return;
    deviceDraft.value = {
      templateId: payload.templateId,
      bco: deviceManager.nextBco(template.defaultBcoPrefix),
      name: template.name,
      x: draft.x || 400,
      y: draft.y || 300,
      partId: '',
    };
    deviceDialogMode.value = 'create';
    // Диалог остаётся открытым — пользователь заполняет БЦО
    return;
  }

  if (deviceDialogMode.value === 'rename') {
    const result = deviceManager.rename(draft.deviceId, payload.bco, payload.name);
    if (!result.ok) {
      notify(result.error, 'negative');
      return;
    }
    pushHistory();
    syncDeviceToInstances(result.device);
    deviceDialogOpen.value = false;
    deviceDraft.value = null;
    scheduleRender();
    return;
  }

  const template = getDeviceTemplate(draft.templateId);
  if (!template) return;

  // Создаём устройство, но НЕ размещаем сразу — запускаем ghost placement
  const result = deviceManager.create({
    templateId: draft.templateId,
    bco: payload.bco,
    name: payload.name,
    defaultPrefix: template.defaultBcoPrefix,
  });
  if (!result.ok) {
    notify(result.error, 'negative');
    return;
  }

  // Используем partId из диалога (выбор пользователем)
  const selectedPartId = payload.partId || draft.partId;
  const part = selectedPartId
    ? template.parts.find((p) => p.partId === selectedPartId)
    : getDefaultDevicePart(template);
  if (!part) {
    notify('Часть не выбрана', 'warning');
    return;
  }

  // Сохраняем данные для размещения по клику на канвас
  pendingDeviceCreate = {
    device: result.device,
    part,
    x: draft.x || 400,
    y: draft.y || 300,
  };

  deviceDialogOpen.value = false;
  deviceDraft.value = null;

  // Запускаем ghost placement — пользователь кликает на канвас
  interaction?.startComponentPlacement(part.ugoCode);
}

function onDeviceUpdate(patch = {}) {
  const shape = selectedShape.value;
  const device = shape?.deviceId ? deviceManager.getById(shape.deviceId) : null;
  if (!device) return;
  if (patch.bco !== undefined && !deviceManager.isBcoUnique(patch.bco, device.deviceId)) {
    notify(`БЦО «${patch.bco}» уже используется`, 'negative');
    return;
  }
  // Обновляем без истории для промежуточных символов
  if (patch.bco !== undefined) device.bco = patch.bco;
  if (patch.name !== undefined) device.name = patch.name;
  syncDeviceToInstances(device);
  scheduleRender();
}

function onDeleteDevice() {
  const shape = selectedShape.value;
  const device = shape?.deviceId ? deviceManager.getById(shape.deviceId) : null;
  if (!device) return;
  const instances = getDeviceInstances(device.deviceId);
  if (!window.confirm(`Удалить аппарат «${device.bco}» и все его части (${instances.length})?`)) return;
  pushHistory();
  const ids = new Set(instances.map((s) => s.id));
  const wires = layerManager.getAllShapes().filter(
    (s) => s.type === 'wire' && (ids.has(s.a?.shapeId) || ids.has(s.b?.shapeId))
  );
  const all = [...instances, ...wires];
  layerManager.removeShapes(all);
  groupManager.removeShapesFromGroups(all.map((s) => s.id));
  recomputeWireNets();
  deviceManager.remove(device.deviceId);
  setSelection([]);
  scheduleRender();
}

function onSelectDeviceParts() {
  const device = selectedDevice.value;
  if (!device) return;
  setSelection(getDeviceInstances(device.deviceId));
}

function onAddPartRequested() {
  const device = selectedDevice.value;
  if (!device) return;
  addPartDeviceId.value = device.deviceId;
  addPartDialogOpen.value = true;
}

function onAddPartChosen(partId) {
  const device = addPartDevice.value;
  const template = addPartTemplate.value;
  addPartDialogOpen.value = false;
  if (!device || !template) return;
  const part = getDeviceTemplatePart(template, partId);
  if (!part) return;
  pendingDeviceTemplateId = null;
  pendingDevicePart = { deviceId: device.deviceId, part };
  interaction?.startComponentPlacement(part.ugoCode);
}

function onCreateDeviceTemplate() {
  editingDeviceTemplateId.value = '';
  deviceTemplateDialogOpen.value = true;
}

function onEditDeviceTemplate(templateId) {
  editingDeviceTemplateId.value = templateId || '';
  deviceTemplateDialogOpen.value = true;
}

function onDeviceTemplateSaved() {
  deviceTemplateDialogOpen.value = false;
  scheduleRender();
}

function onDeleteDeviceTemplate(templateId) {
  const used = deviceManager.getAll().some((d) => d.templateId === templateId);
  if (used) {
    notify('Шаблон используется аппаратами проекта', 'warning');
    return;
  }
  if (!window.confirm('Удалить шаблон аппарата?')) return;
  if (!deleteDeviceTemplate(templateId)) {
    notify('Встроенный шаблон нельзя удалить', 'warning');
    return;
  }
}

// ---------------------------------------------------------------------------
// Управление аппаратами из таблицы
// ---------------------------------------------------------------------------
function openCreateDeviceFromMenu() {
  const canvas = mainCanvas.value;
  const rect = canvas?.getBoundingClientRect();
  const x = rect ? rect.width / 2 : 400;
  const y = rect ? rect.height / 2 : 300;
  deviceDraft.value = { x, y };
  deviceDialogMode.value = 'create-template-select';
  deviceDialogOpen.value = true;
}

function onDeviceTableCreate() {
  // Открываем диалог создания — пользователь выбирает шаблон и заполняет БЦО
  const canvas = mainCanvas.value;
  const rect = canvas?.getBoundingClientRect();
  const x = rect ? rect.width / 2 : 400;
  const y = rect ? rect.height / 2 : 300;
  deviceDraft.value = { x, y };
  deviceDialogMode.value = 'create-template-select';
  deviceDialogOpen.value = true;
}

function openCreateDeviceFromPalette(templateId) {
  // Открываем диалог создания устройства с выбранным шаблоном
  const template = getDeviceTemplate(templateId);
  if (!template) return;
  const part = getDefaultDevicePart(template);
  const canvas = mainCanvas.value;
  const rect = canvas?.getBoundingClientRect();
  const x = rect ? rect.width / 2 : 400;
  const y = rect ? rect.height / 2 : 300;
  openCreateDeviceDialog(templateId, x, y);
}

function onDeviceRename(payload) {
  const { deviceId, bco, name } = payload;
  if (!deviceId) return;
  const device = deviceManager.getById(deviceId);
  if (!device) return;
  pushHistory();
  const result = deviceManager.rename(deviceId, bco, name);
  if (!result.ok) {
    notify(result.error, 'negative');
    return;
  }
  syncDeviceToInstances(result.device);
  scheduleRender();
}

function onDeleteDeviceById(deviceId) {
  const device = deviceManager.getById(deviceId);
  if (!device) return;
  const instances = getDeviceInstances(deviceId);
  if (!window.confirm(`Удалить аппарат «${device.bco}» и все его части (${instances.length})?`)) return;
  pushHistory();
  const ids = new Set(instances.map((s) => s.id));
  const wires = layerManager.getAllShapes().filter(
    (s) => s.type === 'wire' && (ids.has(s.a?.shapeId) || ids.has(s.b?.shapeId))
  );
  const all = [...instances, ...wires];
  layerManager.removeShapes(all);
  groupManager.removeShapesFromGroups(all.map((s) => s.id));
  recomputeWireNets();
  deviceManager.remove(deviceId);
  setSelection([]);
  scheduleRender();
}

function onDeleteSelectedDevices(deviceRows) {
  if (!deviceRows?.length) return;
  if (!window.confirm(`Удалить ${deviceRows.length} аппаратов и все их части?`)) return;
  pushHistory();
  for (const row of deviceRows) {
    const device = deviceManager.getById(row.deviceId);
    if (!device) continue;
    const instances = getDeviceInstances(device.deviceId);
    const ids = new Set(instances.map((s) => s.id));
    const wires = layerManager.getAllShapes().filter(
      (s) => s.type === 'wire' && (ids.has(s.a?.shapeId) || ids.has(s.b?.shapeId))
    );
    layerManager.removeShapes([...instances, ...wires]);
    groupManager.removeShapesFromGroups([...ids, ...wires.map((w) => w.id)]);
    deviceManager.remove(device.deviceId);
  }
  recomputeWireNets();
  setSelection([]);
  scheduleRender();
}

function onSelectDevicePartsById(deviceRows) {
  if (!deviceRows?.length) return;
  const shapes = [];
  for (const row of deviceRows) {
    shapes.push(...getDeviceInstances(row.deviceId));
  }
  setSelection(shapes);
}

function onDeviceTableSelectParts(rows) {
  // Синхронизация выделения: таблица аппаратов ↔ холст
  deviceTableSelectedRows.value = rows || [];
  if (!rows?.length) {
    setSelection([]);
    return;
  }
  const shapes = [];
  for (const row of rows) {
    shapes.push(...getDeviceInstances(row.deviceId));
  }
  setSelection(shapes);
}

function onFocusDevice(deviceId) {
  const instances = getDeviceInstances(deviceId);
  if (!instances.length) return;
  const shape = instances[0];
  focusWireOrShape(shape);
}

// ===========================================================================
// Обработчики таблицы частей аппаратов
// ===========================================================================
function onSelectAllPartsTable() {
  const allPartIds = [];
  for (const shape of layerManager.getAllShapes()) {
    if (shape.type === 'component' && shape.deviceId && shape.partId) {
      allPartIds.push(shape.id);
    }
  }
  tableSelectedPartIds.value = allPartIds;
  setSelection(
    allPartIds.map((id) => layerManager.getShapeById(id)).filter(Boolean)
  );
}

function onFocusSelectedParts() {
  if (!tableSelectedPartIds.value.length) return;
  const firstShape = layerManager.getShapeById(tableSelectedPartIds.value[0]);
  if (firstShape) focusWireOrShape(firstShape);
}

function onFocusPartInstance(instanceId) {
  const shape = layerManager.getShapeById(instanceId);
  if (shape) focusWireOrShape(shape);
}

function onRenameSelectedDevices() {
  const selectedDeviceShapes = selectedShapes.value.filter((s) => s.deviceId);
  if (!selectedDeviceShapes.length) {
    notify('Не выделено ни одного аппарата', 'warning');
    return;
  }
  const uniqueDevices = new Map();
  for (const shape of selectedDeviceShapes) {
    if (!uniqueDevices.has(shape.deviceId)) {
      uniqueDevices.set(shape.deviceId, shape);
    }
  }
  if (uniqueDevices.size === 1) {
    const deviceId = [...uniqueDevices.keys()][0];
    const device = deviceManager.getById(deviceId);
    if (device) {
      deviceDraft.value = {
        deviceId: device.deviceId,
        bco: device.bco,
        name: device.name,
      };
      deviceDialogMode.value = 'rename';
      deviceDialogOpen.value = true;
    }
  } else {
    notify('Переименование нескольких аппаратов: выделите части одного аппарата', 'warning');
  }
}

function onSelectAllParts() {
  const selectedDeviceShapes = selectedShapes.value.filter((s) => s.deviceId);
  if (!selectedDeviceShapes.length) return;
  const uniqueDevices = new Set();
  for (const shape of selectedDeviceShapes) {
    uniqueDevices.add(shape.deviceId);
  }
  const allParts = [];
  for (const deviceId of uniqueDevices) {
    allParts.push(...getDeviceInstances(deviceId));
  }
  setSelection(allParts);
}

function exportDeviceTableCSV() {
  const rows = devices.value.map((d) => ({
    bco: d.bco || '',
    name: d.name || '',
    templateId: d.templateId || '',
    createdAt: d.createdAt || 0,
  }));
  ExportManager.exportDeviceTableCSV(rows, 'devices.csv');
}

function focusWireOrShape(shape) {
  const canvas = mainCanvas.value;
  if (!canvas) {
    scheduleRender();
    return;
  }
  setSelection([shape]);
  const rect = canvas.getBoundingClientRect();
  const b = shape.getBounds ? shape.getBounds() : { x: shape.x, y: shape.y, width: 40, height: 40 };
  const pad = 80;
  const sx = (rect.width - pad * 2) / Math.max(1, b.width);
  const sy = (rect.height - pad * 2) / Math.max(1, b.height);
  const next = Math.min(4, Math.max(0.4, Math.min(sx, sy)));
  scale.value = next;
  panX.value = rect.width / 2 - (b.x + b.width / 2) * next;
  panY.value = rect.height / 2 - (b.y + b.height / 2) * next;
  scheduleRender();
}

function placeComponent(type, x, y) {
  if (!getDefinition(type)) return;

  // Размещение части аппарата после диалога — ghost placement
  if (pendingDeviceCreate) {
    const ctx = pendingDeviceCreate;
    pendingDeviceCreate = null;
    const shape = createDevicePartInstance(ctx.device, ctx.part, x, y);
    if (!shape) {
      notify('Слой заблокирован', 'warning');
      return;
    }
    setSelection([shape]);
    scheduleRender();
    return;
  }

  // Размещение аппарата: сначала создаём Device и запрашиваем БЦО
  if (pendingDeviceTemplateId) {
    const templateId = pendingDeviceTemplateId;
    pendingDeviceTemplateId = null;
    openCreateDeviceDialog(templateId, x, y);
    return;
  }

  // Размещение дополнительной части существующего аппарата
  if (pendingDevicePart) {
    const ctx = pendingDevicePart;
    pendingDevicePart = null;
    const device = deviceManager.getById(ctx.deviceId);
    if (!device) return;
    pushHistory();
    const shape = createDevicePartInstance(device, ctx.part, x, y);
    if (!shape) {
      notify('Слой заблокирован', 'warning');
      return;
    }
    setSelection([shape]);
    scheduleRender();
    return;
  }

  pushHistory();
  const label = nextLabelFor(type, labelsForType(type));
  const shape = new ComponentShape({ componentType: type, x, y, label });
  if (!layerManager.addShape(shape)) {
    notify('Слой заблокирован', 'warning');
    return;
  }
  setSelection([shape]);
  scheduleRender();
}

function sameRef(a, b) {
  if (!a || !b) return false;
  if (a.shapeId !== undefined && b.shapeId !== undefined) {
    const aKey = a.pin !== undefined ? a.pin : a.terminal;
    const bKey = b.pin !== undefined ? b.pin : b.terminal;
    return a.shapeId === b.shapeId && aKey === bKey;
  }
  if (a.x !== undefined && b.x !== undefined) {
    return Math.abs(a.x - b.x) < 0.5 && Math.abs(a.y - b.y) < 0.5;
  }
  return false;
}

function refPoint(ref) {
  if (!ref) return null;
  if (ref.shapeId !== undefined && ref.shapeId !== null) {
    const shape = layerManager.getShapeById(ref.shapeId);
    if (!shape || typeof shape.getTerminalPosition !== 'function') return null;
    return shape.getTerminalPosition(ref.pin !== undefined ? ref.pin : ref.terminal);
  }
  if (Number.isFinite(ref.x) && Number.isFinite(ref.y)) return { x: ref.x, y: ref.y };
  return null;
}

// Поиск провода и сегмента под точкой (для Т-образных соединений)
function findWireAttachmentAt(point, tolPx = 12) {
  if (!point) return null;
  const tolerance = tolPx / (scale.value || 1);
  let best = null;
  for (const s of layerManager.getAllShapes()) {
    if (s.type !== 'wire' || typeof s.findSegmentAt !== 'function') continue;
    const seg = s.findSegmentAt(point.x, point.y, tolerance);
    if (seg && (!best || seg.dist < best.dist)) {
      best = { wire: s, segIndex: seg.index, point: seg.point, dist: seg.dist };
    }
  }
  return best;
}

// Середина самого длинного сегмента провода
function midpointOnWire(wire) {
  const pts = wire && wire.getPoints ? wire.getPoints() : [];
  if (pts.length < 2) return null;
  let best = null;
  for (let i = 0; i < pts.length - 1; i++) {
    const len = Math.hypot(pts[i + 1].x - pts[i].x, pts[i + 1].y - pts[i].y);
    if (!best || len > best.len) best = { len, index: i };
  }
  if (!best) return null;
  const p1 = pts[best.index];
  const p2 = pts[best.index + 1];
  return { segIndex: best.index, point: { x: (p1.x + p2.x) / 2, y: (p1.y + p2.y) / 2 } };
}

// Препятствия для роутера — bounding box компонентов (кроме указанных)
function collectObstacles(excludeIds = []) {
  const exclude = new Set(excludeIds);
  const rects = [];
  for (const s of layerManager.getInteractiveShapes()) {
    if (!s || s.type !== 'component') continue;
    if (exclude.has(s.id)) continue;
    if (s.componentType === 'junction') continue;
    const b = s.getAABB ? s.getAABB() : s.getBounds();
    if (b && b.width > 0 && b.height > 0) rects.push(b);
  }
  return rects;
}

// Сегменты существующих проводов — на них нельзя ставить точку сгиба
function collectWireSegments(excludeIds = []) {
  const exclude = new Set(excludeIds);
  const segs = [];
  for (const s of layerManager.getInteractiveShapes()) {
    if (!s || s.type !== 'wire' || exclude.has(s.id)) continue;
    // Используем getPoints() — возвращает ВСЕ точки маршрута (включая автоматические углы)
    // getPoints() → getRouteInfo() → getOtherWireSegments() → getAnchorPoints() — без рекурсии,
    // потому что getAnchorPoints() не вызывает getRouteInfo()
    const pts = typeof s.getPoints === 'function' ? s.getPoints() : [];
    for (let i = 0; i < pts.length - 1; i++) segs.push({ a: pts[i], b: pts[i + 1] });
  }
  return segs;
}

// Обновление маршрутов проводов, привязанных к компонентам
function updateWireRoutesForComponent(shapeIds) {
  // shapeIds может быть числом или массивом
  const ids = Array.isArray(shapeIds) ? shapeIds : [shapeIds];

  const allShapes = layerManager.getAllShapes();
  const wires = allShapes.filter((s) => s.type === 'wire');
  const exclude = ids;
  const step = gridStep.value || 50;

  // Собираем bounding box перемещённых фигур
  const movedBBoxes = [];
  for (const id of ids) {
    const shape = layerManager.getShapeById(id);
    if (shape && shape.getBounds) {
      const bb = shape.getBounds();
      movedBBoxes.push({
        x0: bb.x, y0: bb.y,
        x1: bb.x + bb.width,
        y1: bb.y + bb.height,
      });
    }
  }

  // Проверка: лежит ли точка внутри bounding box
  function pointInMovedBBox(pt) {
    if (!pt) return false;
    for (const bb of movedBBoxes) {
      if (pt.x >= bb.x0 && pt.x <= bb.x1 && pt.y >= bb.y0 && pt.y <= bb.y1) {
        return true;
      }
    }
    return false;
  }

  // Привязываем препятствия (компоненты) к сетке
  const rawObstacles = collectObstacles(exclude);
  const obstacles = rawObstacles.map((r) => ({
    x: Math.round(r.x / step) * step,
    y: Math.round(r.y / step) * step,
    width: Math.round(r.width / step) * step,
    height: Math.round(r.height / step) * step,
  }));

  // Добавляем перемещённые фигуры как препятствия (не только компоненты, но и другие фигуры)
  for (const bb of movedBBoxes) {
    obstacles.push({
      x: Math.round(bb.x0 / step) * step,
      y: Math.round(bb.y0 / step) * step,
      width: Math.round((bb.x1 - bb.x0) / step) * step,
      height: Math.round((bb.y1 - bb.y0) / step) * step,
    });
  }

  // Привязываем сегменты существующих проводов к сетке (для запрета точек сгиба)
  const rawAvoidSegments = collectWireSegments(exclude);
  const avoidSegments = rawAvoidSegments.map((s) => ({
    a: { x: Math.round(s.a.x / step) * step, y: Math.round(s.a.y / step) * step },
    b: { x: Math.round(s.b.x / step) * step, y: Math.round(s.b.y / step) * step },
  }));

  // Собираем ID всех проводов, которые будут перестраиваться
  const toReroute = [];
  for (const wire of wires) {
    // 1. Провод привязан к перемещённой фигуре
    const isLinked = ids.some((id) =>
      (wire.a && wire.a.shapeId === id) || (wire.b && wire.b.shapeId === id)
    );
    if (isLinked && !wire.manualRoute) {
      toReroute.push(wire);
      continue;
    }

    // 2. Провод НЕ привязан, но его waypoints лежат на перемещённой фигуре
    //    (точки сгиба между концами провода — нужно перестроить)
    if (!wire.manualRoute && wire.waypoints && wire.waypoints.length > 0) {
      let hasOverlap = false;
      for (const wp of wire.waypoints) {
        if (wp && pointInMovedBBox(wp)) {
          hasOverlap = true;
          break;
        }
      }
      if (hasOverlap) {
        toReroute.push(wire);
      }
    }
  }

  // Препятствия от других проводов (не перестраиваемых)
  const wireClearance = 20; // увеличенный зазор между проводами
  const staticWireObstacles = [];
  for (const other of wires) {
    if (toReroute.some((w) => w.id === other.id)) continue;
    // Используем getPoints() — возвращает ВСЕ точки маршрута (включая автоматические углы)
    const pts = typeof other.getPoints === 'function' ? other.getPoints() : [];
    for (let i = 0; i < pts.length - 1; i++) {
      const a = pts[i];
      const b = pts[i + 1];
      const horizontal = Math.abs(a.y - b.y) < 0.5;
      if (horizontal) {
        const minX = Math.round(Math.min(a.x, b.x) / step) * step;
        const maxX = Math.round(Math.max(a.x, b.x) / step) * step;
        const midY = Math.round((a.y + b.y) / 2 / step) * step;
        staticWireObstacles.push({
          x: minX,
          y: midY - wireClearance / 2,
          width: Math.max(step, maxX - minX),
          height: wireClearance,
        });
      } else {
        const midX = Math.round((a.x + b.x) / 2 / step) * step;
        const minY = Math.round(Math.min(a.y, b.y) / step) * step;
        const maxY = Math.round(Math.max(a.y, b.y) / step) * step;
        staticWireObstacles.push({
          x: midX - wireClearance / 2,
          y: minY,
          width: wireClearance,
          height: Math.max(step, maxY - minY),
        });
      }
    }
  }

  // Перестраиваем по очереди, добавляя уже перестроенные в препятствия
  const builtObstacles = [...obstacles, ...staticWireObstacles];

  // Проверка пересечения двух ортогональных сегментов
  function segmentsOverlap(s1a, s1b, s2a, s2b) {
    const h1 = Math.abs(s1a.y - s1b.y) < 0.5;
    const h2 = Math.abs(s2a.y - s2b.y) < 0.5;

    // Параллельные — проверяем совпадение линии
    if (h1 && h2) {
      return Math.abs(s1a.y - s2a.y) < 0.5;
    }
    if (!h1 && !h2) {
      return Math.abs(s1a.x - s2a.x) < 0.5;
    }

    // Перпендикулярные — проверяем пересечение
    const h = h1 ? [s1a, s1b] : [s2a, s2b];
    const v = h1 ? [s2a, s2b] : [s1a, s1b];

    // Точка пересечения
    const ix = v[0].x;
    const iy = h[0].y;

    // Проверка, что точка пересечения лежит на обоих сегментах
    const hMinX = Math.min(h[0].x, h[1].x);
    const hMaxX = Math.max(h[0].x, h[1].x);
    const vMinY = Math.min(v[0].y, v[1].y);
    const vMaxY = Math.max(v[0].y, v[1].y);

    return ix >= hMinX && ix <= hMaxX && iy >= vMinY && iy <= vMaxY;
  }

  // Проверка: пересекает ли провод wire какие-либо сегменты из checkSegs
  function wireOverlapsSegments(wire, checkSegs) {
    const pts = wire.getPoints();
    for (let i = 0; i < pts.length - 1; i++) {
      for (const seg of checkSegs) {
        if (segmentsOverlap(pts[i], pts[i + 1], seg.a, seg.b)) {
          return true;
        }
      }
    }
    return false;
  }

  // Дополнительно: проверяем ВСЕ провода на наложение сегментов друг на друга
  // (не только те, что привязаны к перемещённым компонентам)
  const allWireSegments = [];
  for (const wire of wires) {
    if (wire.manualRoute) continue;
    const pts = typeof wire.getPoints === 'function' ? wire.getPoints() : [];
    for (let i = 0; i < pts.length - 1; i++) {
      allWireSegments.push({ wireId: wire.id, a: pts[i], b: pts[i + 1] });
    }
  }

  // Проверяем пересечение сегментов
  const wiresToRerouteFromOverlap = new Set();
  for (let i = 0; i < allWireSegments.length; i++) {
    for (let j = i + 1; j < allWireSegments.length; j++) {
      const seg1 = allWireSegments[i];
      const seg2 = allWireSegments[j];
      // Пропускаем сегменты одного провода
      if (seg1.wireId === seg2.wireId) continue;
      // Проверяем пересечение
      if (segmentsOverlap(seg1.a, seg1.b, seg2.a, seg2.b)) {
        wiresToRerouteFromOverlap.add(seg1.wireId);
        wiresToRerouteFromOverlap.add(seg2.wireId);
      }
    }
  }

  // Добавляем провода с наложением в список перестроения
  for (const wire of wires) {
    if (wiresToRerouteFromOverlap.has(wire.id) && !toReroute.includes(wire) && !wire.manualRoute) {
      toReroute.push(wire);
    }
  }

  for (const wire of toReroute) {
    const pa = wire.getEndpoint(wire.a);
    const pb = wire.getEndpoint(wire.b);
    if (!pa || !pb) continue;

    // Сохраняем СТАРЫЕ сегменты провода — новый маршрут не должен на них накладываться
    const oldSegments = [];
    if (!wire.manualRoute) {
      const oldPts = typeof wire.getPoints === 'function' ? wire.getPoints() : [];
      for (let i = 0; i < oldPts.length - 1; i++) {
        oldSegments.push({ a: oldPts[i], b: oldPts[i + 1] });
      }
    }

    // Привязываем терминалы к сетке
    const snappedA = { x: Math.round(pa.x / step) * step, y: Math.round(pa.y / step) * step };
    const snappedB = { x: Math.round(pb.x / step) * step, y: Math.round(pb.y / step) * step };

    // Многократное перестроение: если сегменты накладываются на другие провода ИЛИ на СВОИ старые сегменты,
    // добавляем их в препятствия и пробуем снова (до 3 попыток)
    let maxAttempts = 3;
    let route = null;

    while (maxAttempts-- > 0) {
      route = routeOrthogonal(snappedA, snappedB, builtObstacles, { avoidSegments });
      if (route.length < 2) break;

      // Проверяем наложение на статические провода (не перестраиваемые)
      const wireSegs = [];
      for (let i = 0; i < route.length - 1; i++) {
        wireSegs.push({ a: route[i], b: route[i + 1] });
      }

      // Собираем сегменты всех проводов, которые НЕ перестраиваются
      const staticSegs = [];
      for (const other of wires) {
        if (toReroute.some((w) => w.id === other.id)) continue;
        const otherPts = typeof other.getPoints === 'function' ? other.getPoints() : [];
        for (let i = 0; i < otherPts.length - 1; i++) {
          staticSegs.push({ a: otherPts[i], b: otherPts[i + 1] });
        }
      }

      // Проверяем пересечение
      let hasOverlap = false;
      for (const ws of wireSegs) {
        // 1. Проверяем наложение на другие провода
        for (const ss of staticSegs) {
          if (segmentsOverlap(ws.a, ws.b, ss.a, ss.b)) {
            hasOverlap = true;
            // Добавляем пересекаемый сегмент как препятствие
            const sa = ss.a, sb = ss.b;
            const h = Math.abs(sa.y - sb.y) < 0.5;
            if (h) {
              const minX = Math.round(Math.min(sa.x, sb.x) / step) * step;
              const maxX = Math.round(Math.max(sa.x, sb.x) / step) * step;
              const midY = Math.round((sa.y + sb.y) / 2 / step) * step;
              builtObstacles.push({
                x: minX, y: midY - wireClearance,
                width: Math.max(step * 2, maxX - minX),
                height: wireClearance * 2,
              });
            } else {
              const midX = Math.round((sa.x + sb.x) / 2 / step) * step;
              const minY = Math.round(Math.min(sa.y, sb.y) / step) * step;
              const maxY = Math.round(Math.max(sa.y, sb.y) / step) * step;
              builtObstacles.push({
                x: midX - wireClearance, y: minY,
                width: wireClearance * 2,
                height: Math.max(step * 2, maxY - minY),
              });
            }
            break;
          }
        }
        if (hasOverlap) break;

        // 2. Проверяем наложение на СВОИ же старые сегменты
        if (!hasOverlap && oldSegments.length > 0) {
          for (const os of oldSegments) {
            if (segmentsOverlap(ws.a, ws.b, os.a, os.b)) {
              hasOverlap = true;
              // Добавляем старый сегмент как препятствие
              const sa = os.a, sb = os.b;
              const h = Math.abs(sa.y - sb.y) < 0.5;
              if (h) {
                const minX = Math.round(Math.min(sa.x, sb.x) / step) * step;
                const maxX = Math.round(Math.max(sa.x, sb.x) / step) * step;
                const midY = Math.round((sa.y + sb.y) / 2 / step) * step;
                builtObstacles.push({
                  x: minX, y: midY - wireClearance,
                  width: Math.max(step * 2, maxX - minX),
                  height: wireClearance * 2,
                });
              } else {
                const midX = Math.round((sa.x + sb.x) / 2 / step) * step;
                const minY = Math.round(Math.min(sa.y, sb.y) / step) * step;
                const maxY = Math.round(Math.max(sa.y, sb.y) / step) * step;
                builtObstacles.push({
                  x: midX - wireClearance, y: minY,
                  width: wireClearance * 2,
                  height: Math.max(step * 2, maxY - minY),
                });
              }
              break;
            }
          }
        }
        if (hasOverlap) break;
      }

      if (!hasOverlap) break; // Нет наложений — выходим
    }

    if (!route) route = [{ x: snappedA.x, y: snappedA.y }, { x: snappedB.x, y: snappedB.y }];

    wire.setRoutePoints(route);

    // Очищаем waypoints — маршрут перестроен автоматически
    if (wire.waypoints && wire.waypoints.length > 0) {
      wire.waypoints = [];
    }

    // Добавляем перестроенный провод в препятствия для следующих
    for (let i = 0; i < route.length - 1; i++) {
      const a = route[i];
      const b = route[i + 1];
      const horizontal = Math.abs(a.y - b.y) < 0.5;
      if (horizontal) {
        const minX = Math.round(Math.min(a.x, b.x) / step) * step;
        const maxX = Math.round(Math.max(a.x, b.x) / step) * step;
        const midY = Math.round((a.y + b.y) / 2 / step) * step;
        builtObstacles.push({
          x: minX,
          y: midY - wireClearance / 2,
          width: Math.max(step, maxX - minX),
          height: wireClearance,
        });
      } else {
        const midX = Math.round((a.x + b.x) / 2 / step) * step;
        const minY = Math.round(Math.min(a.y, b.y) / step) * step;
        const maxY = Math.round(Math.max(a.y, b.y) / step) * step;
        builtObstacles.push({
          x: midX - wireClearance / 2,
          y: minY,
          width: wireClearance,
          height: Math.max(step, maxY - minY),
        });
      }
    }
  }
}

// Создание провода: refA → refB.
// Маршрут строится ортогонально с обходом компонентов (A*).
// Свободные концы, лежащие на других проводах, образуют автоматический
// узел (branch point) — отдельный компонент не создаётся.
function createWire(refA, refB, waypoints = [], wireHit = null) {
  if (!refA || !refB) return;
  let a = refA;
  let b = refB;

  // Проекция свободных концов точно на ближайший провод → автоматический Т-узел
  const projA = refPoint(a);
  if (a && a.shapeId === undefined && projA) {
    const hit = findWireAttachmentAt(projA, 6);
    if (hit) a = { x: hit.point.x, y: hit.point.y };
  }
  const projB = refPoint(b);
  if (b && b.shapeId === undefined && projB) {
    const hit = findWireAttachmentAt(projB, 6);
    if (hit) b = { x: hit.point.x, y: hit.point.y };
  }

  let wps = Array.isArray(waypoints)
    ? waypoints.map((p) => ({ x: Number(p.x) || 0, y: Number(p.y) || 0 }))
    : [];

  // Проверка дубликата
  const exists = layerManager.getAllShapes().some(
    (s) => s.type === 'wire' &&
      ((sameRef(s.a, a) && sameRef(s.b, b)) || (sameRef(s.a, b) && sameRef(s.b, a)))
  );
  if (exists) {
    notify('Провод уже существует', 'warning');
    return;
  }

  pushHistory();

  // Если маршрут не задан явно — прокладываем с обходом препятствий
  if (wps.length === 0) {
    const pa = refPoint(a);
    const pb = refPoint(b);
    if (pa && pb) {
      const exclude = [];
      if (a.shapeId !== undefined && a.shapeId !== null) exclude.push(a.shapeId);
      if (b.shapeId !== undefined && b.shapeId !== null) exclude.push(b.shapeId);
      const obstacles = collectObstacles(exclude);
      const avoidSegments = collectWireSegments();
      const route = routeOrthogonal(pa, pb, obstacles, { avoidSegments });
      wps = route.slice(1, -1).map((p) => ({ x: p.x, y: p.y }));
    }
  }

  const wire = new WireShape({ a, b, waypoints: wps, stroke: currentStroke.value });
  if (!layerManager.addShape(wire)) {
    notify('Слой заблокирован', 'warning');
    return;
  }
  // Пересчёт цепей и наследование номера цепи в режиме perNet
  recomputeWireNets();
  if (wireNumbering.value.settings.mode === 'perNet') {
    const net = wireNumbering.value.nets.find((n) => n.netId === wire.netId);
    if (net && net.number) applyWireFullNumber(wire, net.number);
  }
  setSelection([wire]);
  scheduleRender();
}

function toggleSwitch(shape) {
  if (!shape || shape.type !== 'component') return;
  pushHistory();
  shape.closed = !shape.closed;
  scheduleRender();
}

function editText(shape) {
  if (!shape || shape.type !== 'text') return;
  openTextDialog((text) => {
    pushHistory();
    shape.text = text;
    scheduleRender();
  }, shape.text);
}

// ===========================================================================
// Операции с выделением
// ===========================================================================
function deleteSelected() {
  const list = [...selectedShapes.value];
  if (!list.length) return;
  pushHistory();
  const ids = new Set(list.map((s) => s.id));
  const connectedWires = layerManager.getAllShapes().filter(
    (s) => s.type === 'wire' && (ids.has(s.a?.shapeId) || ids.has(s.b?.shapeId))
  );
  const all = [...list, ...connectedWires];
  layerManager.removeShapes(all);
  groupManager.removeShapesFromGroups(all.map((s) => s.id));
  recomputeWireNets();

  // Удаляем устройства из таблицы, если у них не осталось частей на холсте
  const deviceIdsWithParts = new Set();
  for (const s of layerManager.getAllShapes()) {
    if (s.type === 'component' && s.deviceId) {
      deviceIdsWithParts.add(s.deviceId);
    }
  }
  const devicesToRemove = devices.value.filter((d) => !deviceIdsWithParts.has(d.deviceId));
  for (const device of devicesToRemove) {
    deviceManager.remove(device.deviceId);
  }

  setSelection([]);
  scheduleRender();
}

function duplicateSelected() {
  const list = [...selectedShapes.value];
  if (!list.length) return;
  pushHistory();
  const idMap = new Map();
  const clones = [];

  for (const shape of list.filter((s) => s.type !== 'wire')) {
    const json = shape.toJSON();
    delete json.id;
    const clone = createShapeFromJSON(json);
    if (!clone) continue;
    idMap.set(shape.id, clone.id);
    clone.move(30, 30);
    layerManager.addShapeToLayer(clone, shape.layerId || layerManager.getActiveLayerId());
    clones.push(clone);
  }

  for (const shape of list.filter((s) => s.type === 'wire')) {
    const json = shape.toJSON();
    delete json.id;
    if (json.a && idMap.has(json.a.shapeId)) json.a.shapeId = idMap.get(json.a.shapeId);
    if (json.b && idMap.has(json.b.shapeId)) json.b.shapeId = idMap.get(json.b.shapeId);
    const clone = createShapeFromJSON(json);
    if (!clone) continue;
    layerManager.addShapeToLayer(clone, shape.layerId || layerManager.getActiveLayerId());
    clones.push(clone);
  }

  setSelection(clones);
  scheduleRender();
}

function groupSelected() {
  const ids = selectedShapes.value.map((s) => s.id);
  if (ids.length < 2) {
    notify('Для группировки выберите минимум 2 фигуры', 'warning');
    return;
  }
  pushHistory();
  groupManager.createGroup(ids);
  scheduleRender();
}

function ungroupSelected() {
  const ids = selectedShapes.value.map((s) => s.id);
  if (!ids.length) return;
  pushHistory();
  groupManager.ungroupByShapeIds(ids);
  scheduleRender();
}

function alignSelected(mode) {
  const list = selectedShapes.value;
  if (list.length < 2) return;
  pushHistory();
  AlignManager.align(list, mode);
  scheduleRender();
}

function distributeSelected(axis) {
  const list = selectedShapes.value;
  if (list.length < 3) {
    notify('Для распределения нужно минимум 3 фигуры', 'warning');
    return;
  }
  pushHistory();
  AlignManager.distribute(list, axis);
  scheduleRender();
}

function rotateSelected() {
  interaction?.rotateSelection(90);
}

function bringToFront() {
  if (!selectedShapes.value.length) return;
  pushHistory();
  layerManager.bringToFront(selectedShapes.value);
  scheduleRender();
}

function sendToBack() {
  if (!selectedShapes.value.length) return;
  pushHistory();
  layerManager.sendToBack(selectedShapes.value);
  scheduleRender();
}

function onShapeUpdate(patch) {
  const shape = selectedShape.value;
  if (!shape) return;
  pushHistory();
  Object.assign(shape, patch);
  scheduleRender();
}

// ===========================================================================
// Нумерация проводов, цепи и общие узлы
// ===========================================================================
function getWires() {
  return layerManager.getAllShapes().filter((s) => s.type === 'wire');
}

// Пересчёт графа соединений и реестра цепей.
// Стабильные netId сохраняются через previousNets.
function recomputeWireNets() {
  const allShapes = layerManager.getAllShapes();
  const wires = allShapes.filter((s) => s.type === 'wire');
  const graph = buildWireGraph(allShapes, {
    commonNodes: wireNumbering.value.commonNodes,
    previousNets: wireNumbering.value.nets,
    netCounter: wireNumbering.value.netCounter,
  });
  applyGraphToWires(wires, graph);
  const previousById = new Map(wireNumbering.value.nets.map((n) => [n.netId, n]));
  const nets = graph.nets.map((net) => {
    const previous = previousById.get(net.netId);
    return {
      ...net,
      number: previous && previous.number ? previous.number : net.number || '',
      numberLocked: previous ? previous.numberLocked === true : net.numberLocked === true,
    };
  });
  wireNumbering.value.nets = nets;
  wireNumbering.value.netCounter = graph.netCounter;
  if (wireNumbering.value.settings.mode === 'perNet') {
    const netById = new Map(nets.map((n) => [n.netId, n]));
    for (const wire of wires) {
      const net = netById.get(wire.netId);
      if (net && net.number && !wire.numberLocked) applyWireFullNumber(wire, net.number);
    }
  }
  return graph;
}

function applyNumberingResult(result) {
  const wires = getWires();
  const wireById = new Map(wires.map((w) => [w.id, w]));
  const wiresByNet = new Map();
  for (const wire of wires) {
    if (!wire.netId) continue;
    if (!wiresByNet.has(wire.netId)) wiresByNet.set(wire.netId, []);
    wiresByNet.get(wire.netId).push(wire);
  }
  for (const assignment of result.assignments) {
    const targets = assignment.perNet
      ? (wiresByNet.get(assignment.netId) || [])
      : [wireById.get(assignment.wireId)].filter(Boolean);
    for (const wire of targets) {
      if (wire.numberLocked) continue;
      applyWireFullNumber(wire, assignment.number);
      wire.labelVisible = true;
    }
  }
  const netById = new Map(wireNumbering.value.nets.map((n) => [n.netId, n]));
  for (const item of result.netNumbers) {
    const net = netById.get(item.netId);
    if (!net) continue;
    net.number = item.number;
  }
  scheduleRender();
}

/**
 * Быстрая нумерация: ОДНА ЦЕПЬ — ОДИН НОМЕР, слева направо, поиск следующего свободного при конфликте.
 */
function applyQuickWireNumbering() {
  const allShapes = layerManager.getAllShapes();
  const wires = allShapes.filter((s) => s.type === 'wire');
  if (!wires.length) {
    notify('В проекте нет проводов', 'warning');
    return;
  }
  pushHistory();
  // Жёстко задаём параметры: perNet, порядок слева направо, политика nextFree
  const settings = {
    mode: 'perNet',
    order: 'leftRight',
    conflictPolicy: 'nextFree',
    reset: 'none',
    scope: 'all',
    start: 1,
    step: 1,
    padding: 0,
    prefix: '',
    suffix: '',
    separator: '',
    template: '{number}',
    preserveExisting: false,
    fillGaps: false,
    showLabels: true,
    fontSize: 9,
    labelColor: '#1d4ed8',
  };
  wireNumbering.value.settings = settings;
  // Пересчитываем граф соединений перед нумерацией
  recomputeWireNets();
  const result = numberWires({
    wires,
    nets: wireNumbering.value.nets,
    settings,
    scope: 'all',
    selectedIds: selectedShapes.value.filter((s) => s.type === 'wire').map((s) => s.id),
    activeLayerId: activeLayerId.value,
    layerNames: Object.fromEntries(layers.value.map((l) => [l.id, l.name])),
    netPrefixes: collectNetPrefixes(wires, allShapes),
  });
  applyNumberingResult(result);
  if (result.conflicts.length) {
    notify(`Нумерация выполнена, конфликтов: ${result.conflicts.length}`, 'warning');
  } else {
    notify(`Пронумеровано цепей: ${result.processed}`, 'positive');
  }
}

function applyWireNumbering(payload = {}) {
  const settings = normalizeSettings(payload.settings || wireNumbering.value.settings);
  const scope = payload.scope || settings.scope || 'all';
  const allShapes = layerManager.getAllShapes();
  const wires = allShapes.filter((s) => s.type === 'wire');
  if (!wires.length) {
    notify('В проекте нет проводов', 'warning');
    return;
  }
  pushHistory();
  wireNumbering.value.settings = settings;
  // Пересчитываем граф соединений перед нумерацией
  recomputeWireNets();
  const result = numberWires({
    wires,
    nets: wireNumbering.value.nets,
    settings,
    scope,
    selectedIds: selectedShapes.value.filter((s) => s.type === 'wire').map((s) => s.id),
    activeLayerId: activeLayerId.value,
    layerNames: Object.fromEntries(layers.value.map((l) => [l.id, l.name])),
    netPrefixes: collectNetPrefixes(wires, allShapes),
  });
  applyNumberingResult(result);
  if (result.conflicts.length) {
    notify(`Нумерация выполнена, конфликтов: ${result.conflicts.length}`, 'warning');
  } else {
    notify(`Пронумеровано цепей: ${result.processed}`, 'positive');
  }
}

function renumberSelected() {
  const ids = selectedShapes.value.filter((s) => s.type === 'wire').map((s) => s.id);
  if (!ids.length) {
    notify('Выберите провода', 'warning');
    return;
  }
  applyNumberingToWires(ids);
}

function applyNumberingToWires(wireIds) {
  const ids = Array.isArray(wireIds) ? wireIds.filter((id) => id !== null && id !== undefined) : [];
  if (!ids.length) {
    notify('Не выбраны провода', 'warning');
    return;
  }
  const allShapes = layerManager.getAllShapes();
  const wires = allShapes.filter((s) => s.type === 'wire');
  pushHistory();
  // Пересчитываем граф перед нумерацией выделенных
  recomputeWireNets();
  const result = numberWires({
    wires,
    nets: wireNumbering.value.nets,
    settings: {
      ...wireNumbering.value.settings,
      scope: 'selection',
    },
    scope: 'selection',
    selectedIds: ids,
    activeLayerId: activeLayerId.value,
    layerNames: Object.fromEntries(layers.value.map((l) => [l.id, l.name])),
    netPrefixes: collectNetPrefixes(wires, allShapes),
  });
  applyNumberingResult(result);
  if (!result.assignments.length) notify('Нет проводов для нумерации', 'warning');
  else notify(`Пронумеровано: ${result.assignments.length}`, 'positive');
}

function clearNumbersForIds(ids) {
  const set = new Set(ids || []);
  if (!set.size) return;
  pushHistory();
  const netIds = new Set();
  for (const wire of getWires()) {
    if (!set.has(wire.id) || wire.numberLocked) continue;
    wire.number = '';
    if (wire.netId) netIds.add(wire.netId);
  }
  for (const net of wireNumbering.value.nets) {
    if (netIds.has(net.netId) && !net.numberLocked) net.number = '';
  }
  scheduleRender();
}

function clearNumbersSelected() {
  const ids = selectedShapes.value.filter((s) => s.type === 'wire').map((s) => s.id);
  if (!ids.length) {
    notify('Выберите провода', 'warning');
    return;
  }
  clearNumbersForIds(ids);
}



// ===========================================================================
// Маркировка аппаратов (БЦО)
// ===========================================================================

/**
 * Быстрая маркировка аппаратов: слева направо, поиск следующего свободного при конфликте.
 */
function applyQuickDeviceNumbering() {
  const activeLayer = layers.value.find((l) => l.id === activeLayerId.value);

  // Очищаем все номера аппаратов перед маркировкой
  pushHistory();
  for (const d of devices.value) {
    d.bco = '';
  }

  const devicesWithMeta = devices.value.map((d) => {
    const instances = getDeviceInstances(d.deviceId);
    const template = getDeviceTemplate(d.templateId);
    let cx = 0, cy = 0;
    if (instances.length) {
      for (const inst of instances) {
        cx += inst.x || 0;
        cy += inst.y || 0;
      }
      cx /= instances.length;
      cy /= instances.length;
    }
    return {
      ...d,
      _x: cx,
      _y: cy,
      _layerId: activeLayer?.id || '',
      _layerName: activeLayer?.name || '',
      _template: template,
      _templateName: template?.name || '',
    };
  });

  if (!devicesWithMeta.length) {
    notify('В проекте нет аппаратов', 'warning');
    return;
  }

  // Жёстко задаём параметры: порядок слева направо, политика nextFree
  const settings = {
    mode: 'sequential',
    order: 'leftRight',
    conflictPolicy: 'nextFree',
    reset: 'none',
    scope: 'all',
    start: 1,
    step: 1,
    padding: 0,
    prefix: '',
    suffix: '',
    separator: '',
    template: '{prefix}{number}',
    preserveExisting: false,
    showLabels: true,
  };
  deviceNumbering.value.settings = settings;

  const result = markDevices({
    devices: devicesWithMeta,
    settings,
    scope: 'all',
    selectedIds: selectedShapes.value
      .filter((s) => s.deviceId)
      .map((s) => s.deviceId)
      .filter(Boolean),
    activeLayerId: activeLayerId.value,
  });

  // Применяем назначения
  const deviceById = new Map(devices.value.map((d) => [d.deviceId, d]));
  for (const assignment of result.assignments) {
    const device = deviceById.get(assignment.deviceId);
    if (!device) continue;
    device.bco = assignment.bco;
    syncDeviceToInstances(device);
  }

  scheduleRender();

  if (result.conflicts.length) {
    notify(`Маркировка выполнена, конфликтов: ${result.conflicts.length}`, 'warning');
  } else {
    notify(`Промаркировано аппаратов: ${result.processed}`, 'positive');
  }
}

function applyDeviceNumbering(payload = {}) {
  const settings = normalizeDeviceSettings(payload.settings || deviceNumbering.value.settings);
  const scope = payload.scope || settings.scope || 'all';
  const activeLayer = layers.value.find((l) => l.id === activeLayerId.value);

  // Очищаем все номера аппаратов перед маркировкой
  pushHistory();
  for (const d of devices.value) {
    d.bco = '';
  }

  // Подготавливаем устройства с дополнительными полями для маркировки
  const devicesWithMeta = devices.value.map((d) => {
    const instances = getDeviceInstances(d.deviceId);
    const template = getDeviceTemplate(d.templateId);
    // Вычисляем центр масс для сортировки
    let cx = 0, cy = 0;
    if (instances.length) {
      for (const inst of instances) {
        cx += inst.x || 0;
        cy += inst.y || 0;
      }
      cx /= instances.length;
      cy /= instances.length;
    }
    return {
      ...d,
      _x: cx,
      _y: cy,
      _layerId: activeLayer?.id || '',
      _layerName: activeLayer?.name || '',
      _template: template,
      _templateName: template?.name || '',
    };
  });

  if (!devicesWithMeta.length) {
    notify('\u0412 \u043f\u0440\u043e\u0435\u043a\u0442\u0435 \u043d\u0435\u0442 \u0430\u043f\u043f\u0430\u0440\u0430\u0442\u043e\u0432', 'warning');
    return;
  }

  pushHistory();
  deviceNumbering.value.settings = settings;

  // Очищаем все номера аппаратов перед маркировкой
  for (const d of devices.value) {
    d.bco = '';
    syncDeviceToInstances(d);
  }

  const result = markDevices({
    devices: devicesWithMeta,
    settings,
    scope,
    selectedIds: selectedShapes.value
      .filter((s) => s.deviceId)
      .map((s) => s.deviceId)
      .filter(Boolean),
    activeLayerId: activeLayerId.value,
  });

  // Применяем назначения
  const deviceById = new Map(devices.value.map((d) => [d.deviceId, d]));
  for (const assignment of result.assignments) {
    const device = deviceById.get(assignment.deviceId);
    if (!device) continue;
    device.bco = assignment.bco;
    syncDeviceToInstances(device);
  }

  scheduleRender();

  if (result.conflicts.length) {
    notify('\u041c\u0430\u0440\u043a\u0438\u0440\u043e\u0432\u043a\u0430 \u0432\u044b\u043f\u043e\u043b\u043d\u0435\u043d\u0430, \u043a\u043e\u043d\u0444\u043b\u0438\u043a\u0442\u043e\u0432: ' + result.conflicts.length, 'warning');
  } else {
    notify('\u041f\u0440\u043e\u043c\u0430\u0440\u043a\u0438\u0440\u043e\u0432\u0430\u043d\u043e \u0430\u043f\u043f\u0430\u0440\u0430\u0442\u043e\u0432: ' + result.processed, 'positive');
  }
}

function setWireNumber(wireId, value) {
  const wire = layerManager.getShapeById(wireId);
  if (!wire || wire.type !== 'wire') return;
  pushHistory();
  wire.number = String(value === undefined || value === null ? '' : value);
  const net = wireNumbering.value.nets.find((n) => n.netId === wire.netId);
  if (net && !net.numberLocked) net.number = wire.number;
  scheduleRender();
}

function toggleWireLock(wireId) {
  const wire = layerManager.getShapeById(wireId);
  if (!wire || wire.type !== 'wire') return;
  pushHistory();
  wire.numberLocked = !wire.numberLocked;
  scheduleRender();
}

function updateWireField(wireId, patch) {
  const wire = layerManager.getShapeById(wireId);
  if (!wire || wire.type !== 'wire') return;
  pushHistory();
  Object.assign(wire, patch || {});
  scheduleRender();
}

function toggleWireLabels() {
  pushHistory();
  wireNumbering.value.settings.showLabels = !wireNumbering.value.settings.showLabels;
  scheduleRender();
}

function toggleDeviceLabels() {
  pushHistory();
  deviceNumbering.value.settings.showLabels = !deviceNumbering.value.settings.showLabels;
  scheduleRender();
}

function mergeWiresIntoCommonNode(wireIds) {
  const ids = new Set(wireIds || []);
  const wires = getWires().filter((w) => ids.has(w.id));
  if (!wires.length) {
    notify('Выберите провода для общего узла', 'warning');
    return;
  }
  pushHistory();
  const allShapes = layerManager.getAllShapes();
  const graph = buildWireGraph(allShapes, {
    commonNodes: wireNumbering.value.commonNodes,
    previousNets: wireNumbering.value.nets,
    netCounter: wireNumbering.value.netCounter,
  });
  const memberKeys = new Set();
  for (const wire of wires) {
    const ends = graph.wireEnds.get(wire.id);
    if (ends?.aKey) memberKeys.add(ends.aKey);
    if (ends?.bKey) memberKeys.add(ends.bKey);
  }
  let sx = 0;
  let sy = 0;
  for (const wire of wires) {
    const b = wire.getBounds();
    sx += b.x + b.width / 2;
    sy += b.y + b.height / 2;
  }
  const node = {
    id: `common_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
    name: `Общий узел ${wireNumbering.value.commonNodes.length + 1}`,
    x: sx / wires.length,
    y: sy / wires.length,
    kind: 'custom',
    memberNodeKeys: Array.from(memberKeys),
    number: '',
    numberLocked: false,
    note: '',
  };
  wireNumbering.value.commonNodes.push(node);
  recomputeWireNets();
  scheduleRender();
  notify('Общий узел создан', 'positive');
}

function splitCommonNodeForWires(wireIds) {
  const ids = new Set(wireIds || []);
  const wires = getWires().filter((w) => ids.has(w.id));
  const nodeIds = new Set(wires.map((w) => w.commonNodeId).filter(Boolean));
  if (!nodeIds.size) {
    notify('У выделенных проводов нет общего узла', 'warning');
    return;
  }
  pushHistory();
  wireNumbering.value.commonNodes = wireNumbering.value.commonNodes.filter((n) => !nodeIds.has(n.id));
  recomputeWireNets();
  scheduleRender();
  notify('Общий узел удалён', 'positive');
}

function mergeSelectedIntoCommonNode() {
  const ids = selectedShapes.value.filter((s) => s.type === 'wire').map((s) => s.id);
  mergeWiresIntoCommonNode(ids);
}

function splitSelectedCommonNode() {
  const ids = selectedShapes.value.filter((s) => s.type === 'wire').map((s) => s.id);
  splitCommonNodeForWires(ids);
}

function focusWire(wireId) {
  const wire = layerManager.getShapeById(wireId);
  if (!wire) return;
  setSelection([wire]);
  const canvas = mainCanvas.value;
  if (!canvas) {
    scheduleRender();
    return;
  }
  const rect = canvas.getBoundingClientRect();
  const b = wire.getBounds();
  const pad = 80;
  const sx = (rect.width - pad * 2) / Math.max(1, b.width);
  const sy = (rect.height - pad * 2) / Math.max(1, b.height);
  const next = Math.min(4, Math.max(0.4, Math.min(sx, sy)));
  scale.value = next;
  panX.value = rect.width / 2 - (b.x + b.width / 2) * next;
  panY.value = rect.height / 2 - (b.y + b.height / 2) * next;
  scheduleRender();
}

function selectWiresByIds(ids) {
  const list = (ids || [])
    .map((id) => layerManager.getShapeById(id))
    .filter((s) => s && s.type === 'wire');
  setSelection(list);
}

function selectDevicesByIds(ids) {
  const deviceIds = new Set(ids || []);
  if (!deviceIds.size) {
    setSelection([]);
    return;
  }
  const list = layerManager
    .getAllShapes()
    .filter((s) => s && s.type === 'component' && deviceIds.has(s.deviceId));
  setSelection(list);
}

function openNumberEditDialog(wire) {
  if (!wire || wire.type !== 'wire') return;
  numberEditWireId.value = wire.id;
  numberEditValue.value = wire.number || '';
  numberEditOpen.value = true;
}

function confirmNumberEdit() {
  const id = numberEditWireId.value;
  numberEditOpen.value = false;
  numberEditWireId.value = null;
  if (id !== null && id !== undefined) setWireNumber(id, numberEditValue.value);
}

function onAssignNumber() {
  const wire = selectedShape.value;
  if (!wire || wire.type !== 'wire') return;
  applyNumberingToWires([wire.id], null);
}

function onClearNumber() {
  const wire = selectedShape.value;
  if (!wire || wire.type !== 'wire') return;
  clearNumbersForIds([wire.id]);
}

function onToggleNumberLock() {
  const wire = selectedShape.value;
  if (!wire || wire.type !== 'wire') return;
  toggleWireLock(wire.id);
}

// --- События таблицы проводов ---
function onTableStateUpdate(patch) {
  Object.assign(wireNumbering.value.table, patch || {});
}

function onTableNumberUpdate(payload = {}) {
  if (!payload || payload.wireId === undefined) return;
  setWireNumber(payload.wireId, payload.number);
}

function onTableFieldUpdate(payload = {}) {
  if (!payload || payload.wireId === undefined || !payload.field) return;
  updateWireField(payload.wireId, { [payload.field]: payload.value });
}

function onTableToggleLock(wireId) {
  toggleWireLock(wireId);
}

function onTableClearNumbers(ids) {
  clearNumbersForIds(ids);
}

function onTableRenumber(payload) {
  const ids = Array.isArray(payload) ? payload : (payload?.ids || []);
  applyNumberingToWires(ids);
}

function onTableMergeCommonNode(ids) {
  mergeWiresIntoCommonNode(ids);
}

function onTableSplitCommonNode(ids) {
  splitCommonNodeForWires(ids);
}

function exportWireTableCSV() {
  const data = wireTableData.value;
  const hidden = new Set(wireNumbering.value.table.hiddenColumns || []);
  const columns = data.columns.filter((c) => !hidden.has(c.key));
  ExportManager.exportWireTableCSV(data.rows, columns, 'wires.csv');
}

// ===========================================================================
// Слои
// ===========================================================================
function addLayer() {
  pushHistory();
  const layer = layerManager.addLayer();
  activeLayerId.value = layer.id;
  leftTab.value = 'layers';
  scheduleRender();
}

function removeLayer(layerId) {
  if (layers.value.length === 1) {
    notify('Нельзя удалить последний слой', 'warning');
    return;
  }
  const layer = layers.value.find((l) => l.id === layerId);
  if (!layer) return;
  if (layer.elements.length) {
    if (!window.confirm(`Слой «${layer.name}» содержит ${layer.elements.length} фигур. Переместить их на другой слой?`)) return;
  }
  const target = layers.value.find((l) => l.id !== layerId);
  pushHistory();
  layerManager.removeLayer(layerId, target?.id);
  scheduleRender();
}

function toggleLayerVisibility(layerId) {
  layerManager.toggleLayerVisibility(layerId);
  scheduleRender();
}

function toggleLayerLock(layerId) {
  layerManager.toggleLayerLock(layerId);
  scheduleRender();
}

function renameLayer(layerId, name) {
  layerManager.renameLayer(layerId, name);
  scheduleRender();
}

function selectLayer(layerId) {
  activeLayerId.value = layerId;
  scheduleRender();
}

function selectElementById(shapeId) {
  const shape = layerManager.getShapeById(shapeId);
  if (!shape) return;
  setSelection([shape]);
}

function selectGroupById(groupId) {
  const group = groupManager.getGroupById(groupId);
  if (!group) return;
  const shapes = group.memberIds
    .map((id) => layerManager.getShapeById(id))
    .filter(Boolean);
  setSelection(shapes);
}

function deleteElementById(shapeId) {
  const shape = layerManager.getShapeById(shapeId);
  if (!shape) return;
  const wires = layerManager.getAllShapes().filter(
    (s) => s.type === 'wire' && (s.a?.shapeId === shapeId || s.b?.shapeId === shapeId)
  );
  const removedIds = new Set([shapeId, ...wires.map((w) => w.id)]);
  pushHistory();
  layerManager.removeShapes([shape, ...wires]);
  groupManager.removeShapesFromGroups(Array.from(removedIds));
  recomputeWireNets();

  // Удаляем устройства из таблицы, если у них не осталось частей на холсте
  if (shape.deviceId) {
    const deviceIdsWithParts = new Set();
    for (const s of layerManager.getAllShapes()) {
      if (s.type === 'component' && s.deviceId) {
        deviceIdsWithParts.add(s.deviceId);
      }
    }
    const devicesToRemove = devices.value.filter((d) => !deviceIdsWithParts.has(d.deviceId));
    for (const device of devicesToRemove) {
      deviceManager.remove(device.deviceId);
    }
  }

  selectedShapes.value = selectedShapes.value.filter((s) => !removedIds.has(s.id));
  renderer?.setSelectedElements(selectedShapes.value);
  scheduleRender();
}

function toggleElementVisibility(shapeId) {
  const shape = layerManager.getShapeById(shapeId);
  if (!shape) return;
  pushHistory();
  shape.visible = !shape.visible;
  scheduleRender();
}

function toggleElementLock(shapeId) {
  const shape = layerManager.getShapeById(shapeId);
  if (!shape) return;
  pushHistory();
  shape.locked = !shape.locked;
  scheduleRender();
}

// ===========================================================================
// Библиотека компонентов
// ===========================================================================
function openCreateComponent() {
  editorMode.value = 'create';
  editorData.value = null;
  editorBuiltinType.value = '';
  editorCanReset.value = false;
  editorOpen.value = true;
}

function openEditComponent(type) {
  const def = getDefinition(type);
  if (!def) return;
  editorMode.value = def.isCustom ? 'edit-custom' : 'edit-builtin';
  editorData.value = {
    symbolId: def.customId || type,
    type,
    name: def.name,
    prefix: def.prefix,
    defaultBcoPrefix: def.defaultBcoPrefix || '',
    cat: def.cat,
    labelY: def.labelY,
    elements: JSON.parse(JSON.stringify(def.elements || [])),
    terminals: JSON.parse(JSON.stringify(def.terminals || [])),
    pins: JSON.parse(JSON.stringify(def.pins || [])),
    vb: { ...def.vb },
    hasOverride: !!def.hasOverride,
    isCustom: !!def.isCustom,
  };
  editorBuiltinType.value = type;
  editorCanReset.value = !!def.hasOverride;
  editorOpen.value = true;
}

function onEditorSave(payload) {
  const { mode, builtinType, data } = payload;
  if (mode === 'create') {
    createCustomComponent(data);
    notify('Компонент добавлен в библиотеку', 'positive');
  } else if (mode === 'edit-custom') {
    const def = getDefinition(builtinType);
    if (def?.customId) updateCustomComponent(def.customId, data);
    notify('Компонент обновлён', 'positive');
  } else if (mode === 'edit-builtin') {
    saveBuiltinOverride(builtinType, data);
    notify('Символ обновлён', 'positive');
  }
  editorOpen.value = false;
  libraryVersion.value += 1;
  scheduleRender();
}

function onEditorReset(type) {
  if (!window.confirm('Сбросить символ к оригиналу?')) return;
  resetBuiltinOverride(type);
  editorOpen.value = false;
  libraryVersion.value += 1;
  scheduleRender();
}

function onDeleteComponent(type) {
  const def = getDefinition(type);
  if (!def?.isCustom) return;
  const instances = layerManager.getAllShapes().filter(
    (s) => s.type === 'component' && s.componentType === type
  );
  let message = `Удалить компонент «${def.name}» из библиотеки?`;
  if (instances.length) message += `\n\nНа холсте используется экземпляров: ${instances.length}. Они тоже будут удалены.`;
  if (!window.confirm(message)) return;

  pushHistory();
  const ids = new Set(instances.map((s) => s.id));
  const wires = layerManager.getAllShapes().filter(
    (s) => s.type === 'wire' && (ids.has(s.a?.shapeId) || ids.has(s.b?.shapeId))
  );
  layerManager.removeShapes([...instances, ...wires]);
  groupManager.removeShapesFromGroups([...ids, ...wires.map((w) => w.id)]);
  recomputeWireNets();
  deleteCustomComponent(type);
  setSelection([]);
  libraryVersion.value += 1;
  scheduleRender();
}

// ===========================================================================
// Текст
// ===========================================================================
function openTextDialog(cb, initial = '') {
  textTarget = cb;
  textValue.value = initial || '';
  textDialog.value = true;
}

function confirmText() {
  const value = textValue.value;
  const target = textTarget;
  textTarget = null;
  textDialog.value = false;
  if (target && value) target(value);
}

// ===========================================================================
// Проект: сохранение/загрузка
// ===========================================================================
function buildProjectData() {
  return {
    version: '4.0',
    formatVersion: 4,
    savedAt: new Date().toISOString(),
    settings: {
      gridStep: gridStep.value,
      snapStep: snapStep.value,
      layout: { splitLeft: splitLeft.value, splitRight: splitRight.value, splitBottom: splitBottom.value },
      showGrid: showGrid.value,
      snapEnabled: snapEnabled.value,
      snapToGrid: snapToGrid.value,
      snapToEndpoints: snapToEndpoints.value,
      snapToMidpoint: snapToMidpoint.value,
      snapToCenter: snapToCenter.value,
      snapToIntersection: snapToIntersection.value,
      snapDistance: snapDistance.value,
      mmPerPx: mmPerPx.value,
      darkTheme: isDarkTheme.value,
      currentStroke: currentStroke.value,
      currentFill: currentFill.value,
      currentStrokeWidth: currentStrokeWidth.value,
      fontSize: fontSize.value,
      units: 'mm',
    },
    layers: serializeLayers(),
    groups: groupManager.toJSON(),
    devices: deviceManager.toJSON(),
    wireNumbering: JSON.parse(JSON.stringify(wireNumbering.value)),
    deviceNumbering: JSON.parse(JSON.stringify(deviceNumbering.value)),
    view: { panX: panX.value, panY: panY.value, scale: scale.value },
    library: {
      ...getLibrarySnapshot(),
      deviceTemplates: getDeviceTemplatesSnapshot(),
    },
  };
}

function saveProject(silent = false) {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(buildProjectData()));
    if (!silent) notify('Проект сохранён', 'positive');
  } catch (e) {
    if (!silent) notify('Ошибка сохранения', 'negative');
  }
}

// Миграция старых проектов: узлы-компоненты → свободные точки (авто-узлы),
// нормализация ортогональных маршрутов проводов.
function migrateJunctionsAndRoutes() {
  for (const layer of layers.value) {
    const junctions = new Map();
    for (const el of layer.elements) {
      if (el && el.type === 'component' && el.componentType === 'junction') {
        junctions.set(el.id, el);
      }
    }
    if (junctions.size) {
      for (const el of layer.elements) {
        if (!el || el.type !== 'wire') continue;
        for (const endKey of ['a', 'b']) {
          const ref = el[endKey];
          if (ref && ref.shapeId !== undefined && ref.shapeId !== null && junctions.has(ref.shapeId)) {
            const j = junctions.get(ref.shapeId);
            el[endKey] = { x: j.x, y: j.y };
          }
        }
      }
      layer.elements = layer.elements.filter(
        (el) => !(el && el.type === 'component' && el.componentType === 'junction')
      );
    }
    for (const el of layer.elements) {
      if (el && el.type === 'wire' && typeof el.normalizeOrthogonal === 'function') {
        el.normalizeOrthogonal();
      }
    }
  }
}

function applyProjectData(rawData) {
  const data = ExportManager.migrateLegacy(rawData);
  if (!data) return false;

  if (data.library) restoreLibrarySnapshot(data.library);
  if (data.library && data.library.deviceTemplates) {
    restoreDeviceTemplatesSnapshot(data.library.deviceTemplates);
  }

  const settings = data.settings || {};
  if (settings.gridStep !== undefined) gridStep.value = Number(settings.gridStep) || 50;
  if (settings.snapStep !== undefined) snapStep.value = Number(settings.snapStep) || 10;
  if (settings.layout) {
    const left = Number(settings.layout.splitLeft);
    const right = Number(settings.layout.splitRight);
    const bottom = Number(settings.layout.splitBottom);
    if (Number.isFinite(left)) splitLeft.value = Math.min(45, Math.max(12, left));
    if (Number.isFinite(right)) splitRight.value = Math.min(88, Math.max(45, right));
    if (Number.isFinite(bottom)) splitBottom.value = Math.min(70, Math.max(10, bottom));
  }
  if (settings.showGrid !== undefined) showGrid.value = !!settings.showGrid;
  if (settings.snapEnabled !== undefined) snapEnabled.value = !!settings.snapEnabled;
  if (settings.snapToGrid !== undefined) snapToGrid.value = !!settings.snapToGrid;
  if (settings.snapToEndpoints !== undefined) snapToEndpoints.value = !!settings.snapToEndpoints;
  if (settings.snapToMidpoint !== undefined) snapToMidpoint.value = !!settings.snapToMidpoint;
  if (settings.snapToCenter !== undefined) snapToCenter.value = !!settings.snapToCenter;
  if (settings.snapToIntersection !== undefined) snapToIntersection.value = !!settings.snapToIntersection;
  if (settings.snapDistance !== undefined) snapDistance.value = Number(settings.snapDistance) || 10;
  if (settings.mmPerPx !== undefined) mmPerPx.value = Number(settings.mmPerPx) || 2;
  if (settings.darkTheme !== undefined) isDarkTheme.value = !!settings.darkTheme;
  if (settings.currentStroke) currentStroke.value = settings.currentStroke;
  if (settings.currentFill) currentFill.value = settings.currentFill;
  if (settings.currentStrokeWidth !== undefined) currentStrokeWidth.value = Number(settings.currentStrokeWidth) || 2;
  if (settings.fontSize !== undefined) fontSize.value = Number(settings.fontSize) || 20;

  const sourceLayers = Array.isArray(data.layers) && data.layers.length
    ? data.layers
    : [{ id: 'layer_1', name: 'Слой 1', visible: true, locked: false, elements: data.elements || [] }];

  layers.value = sourceLayers.map((layer) => ({
    id: layer.id || `layer_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
    name: layer.name || 'Слой',
    visible: layer.visible !== false,
    locked: layer.locked === true,
    color: layer.color || '#3f51b5',
    elements: (layer.elements || []).map(createShapeFromJSON).filter(Boolean),
  }));
  if (!layers.value.length) layers.value = [makeLayer('layer_1', 'Слой 1')];
  migrateJunctionsAndRoutes();

  groups.value = Array.isArray(data.groups)
    ? data.groups.map((g) => ({
      id: g.id,
      name: g.name || 'Группа',
      memberIds: Array.isArray(g.memberIds) ? [...g.memberIds] : [],
    }))
    : [];
  devices.value = Array.isArray(data.devices) ? data.devices.map(normalizeDevice) : [];
  // Подсистема нумерации: миграция старых проектов без секции wireNumbering
  wireNumbering.value = createWireNumberingState(data.wireNumbering || {});
  deviceNumbering.value = createDeviceNumberingState(data.deviceNumbering || {});
  activeLayerId.value = layers.value[0].id;

  if (data.view) {
    panX.value = Number(data.view.panX) || 0;
    panY.value = Number(data.view.panY) || 0;
    scale.value = Number(data.view.scale) || 1;
  }

  recomputeIds();
  recomputeWireNets();
  setSelection([]);
  history.reset(snapshot());
  updateHistoryFlags();
  libraryVersion.value += 1;
  scheduleRender();
  return true;
}

function loadProject() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return false;
    return applyProjectData(JSON.parse(raw));
  } catch (e) {
    console.warn('Не удалось загрузить проект', e);
    return false;
  }
}

function seedDemo() {
  const layer = layers.value[0];
  const battery = new ComponentShape({ componentType: 'battery', x: 200, y: 300, label: 'GB1', value: '9 В' });
  const breaker = new ComponentShape({ componentType: 'breaker', x: 400, y: 300, label: 'QF1', value: '10 A' });
  const sw = new ComponentShape({ componentType: 'switch', x: 600, y: 300, label: 'SA1', closed: true });
  const lamp = new ComponentShape({ componentType: 'lamp', x: 800, y: 300, label: 'HL1', value: '6 В' });
  const ground = new ComponentShape({ componentType: 'ground', x: 200, y: 440, label: '' });
  layer.elements.push(battery, breaker, sw, lamp, ground);
  layer.elements.push(new WireShape({ a: { shapeId: battery.id, terminal: 1 }, b: { shapeId: breaker.id, terminal: 0 } }));
  layer.elements.push(new WireShape({ a: { shapeId: breaker.id, terminal: 1 }, b: { shapeId: sw.id, terminal: 0 } }));
  layer.elements.push(new WireShape({ a: { shapeId: sw.id, terminal: 1 }, b: { shapeId: lamp.id, terminal: 0 } }));
  layer.elements.push(new WireShape({ a: { shapeId: lamp.id, terminal: 1 }, b: { shapeId: battery.id, terminal: 0 } }));
  layer.elements.push(new WireShape({ a: { shapeId: battery.id, terminal: 0 }, b: { shapeId: ground.id, terminal: 0 } }));
  recomputeWireNets();
  history.reset(snapshot());
}

function newProject() {
  if (!window.confirm('\u0421\u043e\u0437\u0434\u0430\u0442\u044c \u043d\u043e\u0432\u0443\u044e \u0441\u0445\u0435\u043c\u0443? \u0422\u0435\u043a\u0443\u0449\u0430\u044f \u0431\u0443\u0434\u0435\u0442 \u043e\u0447\u0438\u0449\u0435\u043d\u0430.')) return;
  pushHistory();
  layers.value = [makeLayer('\u043b\u0430\u0439\u043d_1', '\u0421\u043b\u043e\u0439 1')];
  activeLayerId.value = '\u043b\u0430\u0439\u043d_1';
  groups.value = [];
  devices.value = [];
  deviceManager.setAll([]);
  wireNumbering.value = createWireNumberingState();
  deviceNumbering.value = createDeviceNumberingState();
  tableSelectedIds.value = [];
  setSelection([]);
  panX.value = 0;
  panY.value = 0;
  scale.value = 1;
  scheduleRender();
}

// ===========================================================================
// Импорт / экспорт
// ===========================================================================
function exportJSON() {
  ExportManager.downloadJSON(buildProjectData(), 'schema.json');
}

function exportSVG() {
  renderer?.draw();
  const settings = wireNumbering.value.settings;
  const wireLabels = settings.showLabels
    ? computeWorldLabelAnchors(getWires(), { normalOffset: 10 })
    : [];
  ExportManager.exportSVG(layers.value, {
    background: isDarkTheme.value ? '#1e1e1e' : '#ffffff',
    padding: 24,
    wireLabels,
  }, 'schema.svg');
}

function exportPNG() {
  renderer?.draw();
  ExportManager.exportPNG(mainCanvas.value, 'schema.png', isDarkTheme.value ? '#1e1e1e' : '#ffffff');
}

function importFile() {
  const input = document.createElement('input');
  input.type = 'file';
  input.accept = '.json,application/json';
  input.onchange = async () => {
    const file = input.files?.[0];
    if (!file) return;
    try {
      const data = await ExportManager.readJSONFile(file);
      if (applyProjectData(data)) {
        saveProject(true);
        notify('Схема загружена', 'positive');
      }
    } catch (e) {
      notify('Не удалось прочитать файл', 'negative');
    }
  };
  input.click();
}

// ===========================================================================
// Вид
// ===========================================================================
function zoomBy(factor) {
  const canvas = mainCanvas.value;
  if (!canvas) return;
  const rect = canvas.getBoundingClientRect();
  const cx = rect.width / 2;
  const cy = rect.height / 2;
  const wx = (cx - panX.value) / scale.value;
  const wy = (cy - panY.value) / scale.value;
  const next = Math.min(8, Math.max(0.1, scale.value * factor));
  scale.value = next;
  panX.value = cx - wx * next;
  panY.value = cy - wy * next;
  scheduleRender();
}

function zoomFit() {
  const canvas = mainCanvas.value;
  if (!canvas) return;
  const shapes = layerManager.getVisibleShapes();
  if (!shapes.length) {
    scale.value = 1;
    panX.value = 0;
    panY.value = 0;
    scheduleRender();
    return;
  }
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  for (const shape of shapes) {
    const b = shape.getAABB ? shape.getAABB() : shape.getBounds();
    minX = Math.min(minX, b.x);
    minY = Math.min(minY, b.y);
    maxX = Math.max(maxX, b.x + b.width);
    maxY = Math.max(maxY, b.y + b.height);
  }
  const rect = canvas.getBoundingClientRect();
  const pad = 60;
  const sx = (rect.width - pad * 2) / Math.max(1, maxX - minX);
  const sy = (rect.height - pad * 2) / Math.max(1, maxY - minY);
  const next = Math.min(4, Math.max(0.1, Math.min(sx, sy)));
  scale.value = next;
  panX.value = rect.width / 2 - ((minX + maxX) / 2) * next;
  panY.value = rect.height / 2 - ((minY + maxY) / 2) * next;
  scheduleRender();
}

function toggleGrid() {
  showGrid.value = !showGrid.value;
  scheduleRender();
}

function toggleSnap() {
  snapEnabled.value = !snapEnabled.value;
  scheduleRender();
}

function toggleDark() {
  isDarkTheme.value = !isDarkTheme.value;
  scheduleRender();
}

// ===========================================================================
// Инструменты
// ===========================================================================
function setTool(tool) {
  interaction?.cancel();
  pendingDeviceTemplateId = null;
  pendingDevicePart = null;
  pendingDeviceCreate = null;
  currentTool.value = tool;
  scheduleRender();
}

// ===========================================================================
// Resize левой панели
// ===========================================================================
function onLeftResizeHandleMouseDown(e) {
  e.preventDefault();
  leftResizeDragging = true;
  leftResizeStartX = e.clientX;
  leftResizeStartWidth = splitLeft.value;

  const onMove = (ev) => {
    if (!leftResizeDragging) return;
    const workspace = document.querySelector('.workspace');
    if (!workspace) return;
    const dx = ev.clientX - leftResizeStartX;
    const workspaceWidth = workspace.getBoundingClientRect().width;
    const dxPercent = (dx / workspaceWidth) * 100;
    let next = leftResizeStartWidth + dxPercent;
    next = Math.min(45, Math.max(12, next));
    splitLeft.value = next;
  };

  const onUp = () => {
    leftResizeDragging = false;
    window.removeEventListener('mousemove', onMove);
    window.removeEventListener('mouseup', onUp);
    document.body.style.cursor = '';
    document.body.style.userSelect = '';
  };

  window.addEventListener('mousemove', onMove);
  window.addEventListener('mouseup', onUp);
  document.body.style.cursor = 'col-resize';
  document.body.style.userSelect = 'none';
}

function startPlaceComponent(type) {
  if (!getDefinition(type)) return;
  pendingDeviceTemplateId = null;
  pendingDevicePart = null;
  interaction?.startComponentPlacement(type);
  leftTab.value = 'library';
}

function showComponents() {
  leftTab.value = 'library';
}

function showLayers() {
  leftTab.value = 'layers';
}

// ===========================================================================
// События канваса
// ===========================================================================
function onCanvasMouseDown(e) {
  interaction?.onMouseDown(e);
}

function onCanvasMouseMove(e) {
  interaction?.onMouseMove(e);
}

function onCanvasMouseUp(e) {
  interaction?.onMouseUp(e);
}

function onCanvasMouseLeave() {
  interaction?.onMouseLeave();
}

function onWheel(e) {
  interaction?.onWheel(e);
}

function onDoubleClick(e) {
  interaction?.onDoubleClick(e);
}

// Глобальная переменная для хранения информации о контекстном меню
let contextMenuData = {
  position: { x: 0, y: 0 },
  world: { x: 0, y: 0 },
  targetShape: null
};

function onContextMenuShow(e) {
  // Получаем координаты из события
  if (e && e.position) {
    contextMenuData.position = { x: e.position.x, y: e.position.y };

    // Вычисляем мировые координаты
    if (renderer) {
      contextMenuData.world = renderer.screenToWorld(e.position.x, e.position.y);

      // Находим объект под курсором
      const shapes = layerManager.getInteractiveShapes();
      const tolerance = 6 / scale.value;
      contextMenuData.targetShape = null;

      for (let i = shapes.length - 1; i >= 0; i--) {
        const shape = shapes[i];
        if (shape.hitTest(contextMenuData.world.x, contextMenuData.world.y, tolerance)) {
          contextMenuData.targetShape = shape;
          break;
        }
      }
    }
  }
}

function executeWireAction(action) {
  const { targetShape, world } = contextMenuData;

  // Размещение компонентов
  const placeActions = [
    'place-resistor', 'place-capacitor', 'place-inductor', 'place-lamp',
    'place-switch', 'place-diode', 'place-led', 'place-fuse',
    'place-ground', 'place-battery', 'place-sourceDC',
    'place-sourceAC', 'place-contact', 'place-breaker', 'place-motor',
    'place-relay', 'place-ammeter', 'place-voltmeter'
  ];

  if (placeActions.includes(action)) {
    const componentType = action.replace('place-', '');
    const snapped = snapper.snap(world.x, world.y, [], scale.value);
    placeComponent(componentType, snapped.x, snapped.y);
    return;
  }

  if (!targetShape) return;

  switch (action) {
    case 'create-junction':
      if (targetShape.type === 'wire') {
        interaction?.rerouteWire(targetShape);
      }
      break;
    case 'delete':
      pushHistory();
      layerManager.removeShapes([targetShape]);
      recomputeWireNets();

      // Удаляем устройства из таблицы, если у них не осталось частей на холсте
      if (targetShape.deviceId) {
        const deviceIdsWithParts = new Set();
        for (const s of layerManager.getAllShapes()) {
          if (s.type === 'component' && s.deviceId) {
            deviceIdsWithParts.add(s.deviceId);
          }
        }
        const devicesToRemove = devices.value.filter((d) => !deviceIdsWithParts.has(d.deviceId));
        for (const device of devicesToRemove) {
          deviceManager.remove(device.deviceId);
        }
      }

      setSelection([]);
      scheduleRender();
      break;
  }
}

function onDragOver(e) {
  e.preventDefault();
  if (e.dataTransfer) e.dataTransfer.dropEffect = 'copy';
}

function onDrop(e) {
  e.preventDefault();
  const raw = e.dataTransfer?.getData('text/plain') || '';

  // Перетаскивание шаблона аппарата
  if (raw.startsWith('device:')) {
    const templateId = raw.slice('device:'.length);
    const template = getDeviceTemplate(templateId);
    if (!template) return;
    const part = getDefaultDevicePart(template);
    const def = part ? getDefinition(part.symbolId) : null;
    const world = renderer.screenToWorld(e.clientX, e.clientY);
    const snap = def
      ? snapper.snapComponentToTerminal(world.x, world.y, def.terminals, [], renderer.scale)
      : world;
    pendingDeviceTemplateId = null;
    pendingDevicePart = null;
    openCreateDeviceDialog(templateId, snap.x, snap.y);
    return;
  }

  const type = raw;
  if (!type || !getDefinition(type)) return;
  const world = renderer.screenToWorld(e.clientX, e.clientY);
  const def = getDefinition(type);
  const snap = snapper.snapComponentToTerminal(world.x, world.y, def.terminals, [], renderer.scale);
  placeComponent(type, snap.x, snap.y);
}

// ===========================================================================
// Клавиатура
// ===========================================================================
let clipboard = [];

function isTypingTarget(target) {
  if (!target) return false;
  const tag = target.tagName;
  return ['INPUT', 'TEXTAREA', 'SELECT'].includes(tag) || target.isContentEditable;
}

function copySelected() {
  clipboard = selectedShapes.value.map((shape) => shape.toJSON());
  if (clipboard.length) notify(`Скопировано: ${clipboard.length}`, 'positive');
}

function pasteClipboard() {
  if (!clipboard.length) return;
  pushHistory();
  const idMap = new Map();
  const clones = [];
  for (const original of clipboard.filter((j) => j.type !== 'wire')) {
    const json = JSON.parse(JSON.stringify(original));
    delete json.id;
    const clone = createShapeFromJSON(json);
    if (!clone) continue;
    idMap.set(original.id, clone.id);
    clone.move(40, 40);
    layerManager.addShape(clone);
    clones.push(clone);
  }
  for (const original of clipboard.filter((j) => j.type === 'wire')) {
    const json = JSON.parse(JSON.stringify(original));
    delete json.id;
    if (json.a && idMap.has(json.a.shapeId)) json.a.shapeId = idMap.get(json.a.shapeId);
    if (json.b && idMap.has(json.b.shapeId)) json.b.shapeId = idMap.get(json.b.shapeId);
    const clone = createShapeFromJSON(json);
    if (!clone) continue;
    layerManager.addShape(clone);
    clones.push(clone);
  }
  setSelection(clones);
  scheduleRender();
}

function selectAll() {
  setSelection(layerManager.getInteractiveShapes());
}

function onKeyDown(e) {
  if (editorOpen.value || textDialog.value) return;
  if (isTypingTarget(e.target)) return;

  const ctrl = e.ctrlKey || e.metaKey;

  if (ctrl && e.code === 'KeyZ') {
    e.preventDefault();
    if (e.shiftKey) redo();
    else undo();
    return;
  }
  if (ctrl && e.code === 'KeyY') {
    e.preventDefault();
    redo();
    return;
  }
  if (ctrl && e.code === 'KeyS') {
    e.preventDefault();
    saveProject();
    return;
  }
  if (ctrl && e.code === 'KeyN') {
    e.preventDefault();
    newProject();
    return;
  }
  if (ctrl && e.code === 'KeyO') {
    e.preventDefault();
    importFile();
    return;
  }
  if (ctrl && e.code === 'KeyC') {
    e.preventDefault();
    copySelected();
    return;
  }
  if (ctrl && e.code === 'KeyV') {
    e.preventDefault();
    pasteClipboard();
    return;
  }
  if (ctrl && e.code === 'KeyA') {
    e.preventDefault();
    selectAll();
    return;
  }
  if (ctrl && e.code === 'KeyD') {
    e.preventDefault();
    duplicateSelected();
    return;
  }
  if (ctrl && e.code === 'KeyG') {
    e.preventDefault();
    if (e.shiftKey) ungroupSelected();
    else groupSelected();
    return;
  }

  if (e.key === 'Delete' || e.key === 'Backspace') {
    e.preventDefault();
    deleteSelected();
    return;
  }
  if (e.key === 'Escape') {
    e.preventDefault();
    interaction?.cancel();
    pendingDeviceCreate = null;
    clearWaypointHighlight();
    setSelection([]);
    currentTool.value = 'select';
    scheduleRender();
    return;
  }
  if (e.code === 'Space' && interaction?.wireDraft) {
    e.preventDefault();
    interaction.toggleWireOrientation();
    return;
  }
  if (e.key === 'Enter') {
    if (interaction?.wireDraft) {
      e.preventDefault();
      interaction.finishWireDraftFree();
      return;
    }
    interaction?.finishPolyline(false);
    return;
  }

  if (!ctrl && e.shiftKey && e.code === 'KeyR') {
    e.preventDefault();
    rotateSelected();
    return;
  }

  // Провода: быстрая нумерация и таблица (не конфликтуют с существующими)
  if (ctrl && e.altKey && e.code === 'KeyN') {
    e.preventDefault();
    applyQuickWireNumbering();
    return;
  }
  if (ctrl && e.altKey && e.code === 'KeyT') {
    e.preventDefault();
    openWireTable();
    return;
  }

  const toolMap = {
    KeyV: 'select',
    KeyL: 'line',
    KeyR: 'rect',
    KeyC: 'circle',
    KeyE: 'ellipse',
    KeyT: 'text',
    KeyP: 'polyline',
    KeyF: 'freehand',
    KeyW: 'wire',
  };
  if (!ctrl && toolMap[e.code]) {
    e.preventDefault();
    setTool(toolMap[e.code]);
  }
}

// ===========================================================================
// Наблюдатели
// ===========================================================================
watch([isDarkTheme, showGrid, gridStep, snapStep, snapEnabled], () => scheduleRender());

let layoutSaveTimer = null;
watch([splitLeft, splitRight, splitBottom], () => {
  if (typeof window === 'undefined') return;
  clearTimeout(layoutSaveTimer);
  layoutSaveTimer = setTimeout(() => {
    try {
      localStorage.setItem(LAYOUT_KEY, JSON.stringify({
        splitLeft: splitLeft.value,
        splitRight: splitRight.value,
        splitBottom: splitBottom.value,
      }));
    } catch (e) { /* ignore */ }
  }, 200);
});
watch(mmPerPx, (value) => {
  globalScale.setMmPerPx(value);
  scheduleRender();
});

// Флаг показа маркировки сохраняется в localStorage сразу при переключении
watch(
  () => [wireNumbering.value.settings.showLabels, deviceNumbering.value.settings.showLabels],
  () => saveProject(true)
);

// ===========================================================================
// Жизненный цикл
// ===========================================================================
function beforeUnload() {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(buildProjectData()));
  } catch (e) { /* ignore */ }
}

onMounted(() => {
  unsubscribeLibrary = subscribeLibrary(() => {
    libraryVersion.value += 1;
    scheduleRender();
  });

  globalScale.setMmPerPx(mmPerPx.value);

  const canvas = mainCanvas.value;
  if (!canvas) return;

  renderer = new CanvasRenderer(canvas, layers, renderOptions);
  interaction = new InteractionManager(canvas, renderer, interactionOptions, interactionDeps);

  if (!loadProject()) {
    seedDemo();
    history.reset(snapshot());
  }
  updateHistoryFlags();
  libraryVersion.value += 1;

  resizeObserver = new ResizeObserver(() => scheduleRender());
  resizeObserver.observe(canvas);

  window.addEventListener('keydown', onKeyDown);
  window.addEventListener('beforeunload', beforeUnload);
  autoSaveTimer = setInterval(() => saveProject(true), 30000);

  canvas.focus();
  scheduleRender();
});

onBeforeUnmount(() => {
  window.removeEventListener('keydown', onKeyDown);
  window.removeEventListener('beforeunload', beforeUnload);
  resizeObserver?.disconnect();
  if (autoSaveTimer) clearInterval(autoSaveTimer);
  if (layoutSaveTimer) clearTimeout(layoutSaveTimer);
  if (renderFrame) cancelAnimationFrame(renderFrame);
  unsubscribeLibrary?.();
});
</script>

<style>
html,
body,
#q-app {
  height: 100%;
  margin: 0;
}
</style>

<style scoped>
.cad-app {
  display: flex;
  flex-direction: column;
  height: 100vh;
  width: 100vw;
  overflow: hidden;
  background: #f1f5f9;
  color: #0f172a;
}

.cad-app.theme-dark {
  background: #1e1e1e;
  color: #e5e7eb;
}

.area-menubar {
  flex-shrink: 0;
  min-width: 0;
}

.area-toolbar {
  flex-shrink: 0;
  min-width: 0;
}

.workspace {
  flex: 1;
  min-height: 0;
  min-width: 0;
  display: flex;
  overflow: hidden;
}

.canvas-main {
  flex: 1;
  min-width: 0;
  min-height: 0;
  display: flex;
  overflow: hidden;
  position: relative;
}

.workspace-splitter {
  width: 100%;
  height: 100%;
  display: flex;
}

.workspace-splitter :deep(.q-splitter__before),
.workspace-splitter :deep(.q-splitter__after),
.workspace-splitter :deep(.q-splitter__panel) {
  height: 100%;
  min-height: 0;
  overflow: auto;
  display: flex;
  flex-direction: column;
}

.area-left {
  display: flex;
  flex-direction: column;
  border-right: 1px solid #e2e8f0;
  background: #ffffff;
  box-shadow: 2px 0 8px rgba(0, 0, 0, 0.08);
  overflow: hidden;
}

.area-left-resize-handle {
  position: absolute;
  top: 0;
  right: 0;
  bottom: 0;
  width: 4px;
  cursor: col-resize;
  background: transparent;
  transition: background 0.15s;
}

.area-left-resize-handle:hover {
  background: rgba(63, 81, 181, 0.3);
}

.theme-dark .area-left {
  background: #252526;
  border-color: #3a3a3a;
}

.theme-dark .area-left-resize-handle:hover {
  background: rgba(100, 100, 255, 0.2);
}

.left-tabs {
  flex-shrink: 0;
}

.left-content {
  flex: 1;
  min-height: 0;
  display: flex;
  flex-direction: column;
}

.left-content>* {
  flex: 1;
  min-height: 0;
}

.main-canvas {
  display: block;
  width: 100%;
  height: 100%;
  outline: none;
  touch-action: none;
  -webkit-user-drag: none;
  user-select: none;
}

.area-canvas {
  position: relative;
  width: 100%;
  min-width: 0;
  height: 100%;
  overflow: hidden;
  background: #ffffff;
}

.area-canvas-wrap {
  width: 100%;
  height: 100%;
  min-width: 0;
  min-height: 0;
  display: flex;
  flex-direction: column;
  overflow: hidden;
}

.canvas-splitter {
  width: 100%;
  height: 100%;
  display: flex;
}

.canvas-splitter :deep(.q-splitter__before),
.canvas-splitter :deep(.q-splitter__after),
.canvas-splitter :deep(.q-splitter__panel) {
  width: 100%;
  min-height: 0;
  min-width: 0;
  overflow: hidden;
  display: flex;
  flex-direction: column;
}

.area-bottom {
  width: 100%;
  height: 100%;
  display: flex;
  flex-direction: column;
  overflow: hidden;
  border-top: 1px solid #e2e8f0;
  background: #ffffff;
}

.theme-dark .area-bottom {
  background: #252526;
  border-color: #3a3a3a;
}

.bottom-tabs {
  flex-shrink: 0;
  min-width: 0;
  height: 36px;
}

.bottom-tabs :deep(.q-tab) {
  min-width: 0;
  padding: 0 12px;
}

/* Вкладка неактивна — приглушаем иконку/подпись */
.bottom-tabs :deep(.q-tab--inactive .q-tab__label),
.bottom-tabs :deep(.q-tab--inactive .q-icon) {
  opacity: 0.65;
}

.bottom-panels {
  flex: 1;
  min-height: 0;
  overflow: hidden;
}

.bottom-panels :deep(.q-tab-panel) {
  display: flex !important;
  flex-direction: column;
  overflow: hidden;
  padding: 0;
  height: 100%;
}

.bottom-panels-wrap {
  flex: 1;
  min-height: 0;
  display: flex;
  flex-direction: column;
  overflow: hidden;
}

.theme-dark .area-canvas {
  background: #1e1e1e;
}

.area-props {
  min-width: 0;
  width: 100%;
  height: 100%;
  border-left: 1px solid #e2e8f0;
  background: #ffffff;
  overflow: hidden;
  display: flex;
  flex-direction: column;
}

.theme-dark .area-props {
  background: #252526;
  border-color: #3a3a3a;
}

.area-status {
  flex-shrink: 0;
}

.canvas-hint {
  position: absolute;
  top: 50%;
  left: 50%;
  transform: translate(-50%, -50%);
  text-align: center;
  color: #94a3b8;
  pointer-events: none;
  max-width: 420px;
  background: rgba(255, 255, 255, 0.7);
  border-radius: 12px;
  padding: 16px 22px;
}

.theme-dark .canvas-hint {
  background: rgba(30, 30, 30, 0.7);
}

.canvas-context-menu {
  max-height: 70vh;
  overflow-y: auto;
}

.canvas-context-menu::-webkit-scrollbar {
  width: 6px;
}

.canvas-context-menu::-webkit-scrollbar-track {
  background: transparent;
}

.canvas-context-menu::-webkit-scrollbar-thumb {
  background: rgba(148, 163, 184, 0.4);
  border-radius: 3px;
}

.theme-dark .canvas-context-menu::-webkit-scrollbar-thumb {
  background: rgba(148, 163, 184, 0.3);
}

.hint-title {
  font-size: 15px;
  font-weight: 700;
  margin-top: 6px;
  color: #64748b;
}

.hint-text {
  font-size: 12px;
  line-height: 1.6;
  margin-top: 4px;
}

.settings-grid {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 8px 10px;
}

.help-grid {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 4px 14px;
  font-size: 12px;
}
</style>
 
