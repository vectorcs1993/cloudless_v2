<template>
  <div class="menu-bar" :class="{ 'theme-dark': dark }">
    <div class="brand">
      <q-icon name="electrical_services" size="18px" />
    </div>

    <!-- Файл -->
    <q-btn-dropdown flat no-caps label="Файл" class="menu-btn" content-class="menu-dropdown">
      <q-list dense class="menu-list">
        <q-item clickable v-close-popup @click="$emit('new')">
          <q-item-section avatar><q-icon name="note_add" /></q-item-section>
          <q-item-section>Новая схема</q-item-section>
          <q-item-section side>Ctrl+N</q-item-section>
        </q-item>
        <q-item clickable v-close-popup @click="$emit('import')">
          <q-item-section avatar><q-icon name="folder_open" /></q-item-section>
          <q-item-section>Открыть JSON…</q-item-section>
          <q-item-section side>Ctrl+O</q-item-section>
        </q-item>
        <q-item clickable v-close-popup @click="$emit('save')">
          <q-item-section avatar><q-icon name="save" /></q-item-section>
          <q-item-section>Сохранить</q-item-section>
          <q-item-section side>Ctrl+S</q-item-section>
        </q-item>
        <q-separator />
        <q-item clickable v-close-popup @click="$emit('export-json')">
          <q-item-section avatar><q-icon name="data_object" /></q-item-section>
          <q-item-section>Экспорт JSON</q-item-section>
        </q-item>
        <q-item clickable v-close-popup @click="$emit('export-svg')">
          <q-item-section avatar><q-icon name="image" /></q-item-section>
          <q-item-section>Экспорт SVG</q-item-section>
        </q-item>
        <q-item clickable v-close-popup @click="$emit('export-png')">
          <q-item-section avatar><q-icon name="photo" /></q-item-section>
          <q-item-section>Экспорт PNG</q-item-section>
        </q-item>
      </q-list>
    </q-btn-dropdown>

    <!-- Правка -->
    <q-btn-dropdown flat no-caps label="Правка" class="menu-btn" content-class="menu-dropdown">
      <q-list dense class="menu-list">
        <q-item clickable v-close-popup :disable="!canUndo" @click="$emit('undo')">
          <q-item-section avatar><q-icon name="undo" /></q-item-section>
          <q-item-section>Отменить</q-item-section>
          <q-item-section side>Ctrl+Z</q-item-section>
        </q-item>
        <q-item clickable v-close-popup :disable="!canRedo" @click="$emit('redo')">
          <q-item-section avatar><q-icon name="redo" /></q-item-section>
          <q-item-section>Повторить</q-item-section>
          <q-item-section side>Ctrl+Shift+Z</q-item-section>
        </q-item>
        <q-separator />
        <q-item clickable v-close-popup :disable="!selectionCount" @click="$emit('copy')">
          <q-item-section avatar><q-icon name="content_copy" /></q-item-section>
          <q-item-section>Копировать</q-item-section>
          <q-item-section side>Ctrl+C</q-item-section>
        </q-item>
        <q-item clickable v-close-popup @click="$emit('paste')">
          <q-item-section avatar><q-icon name="content_paste" /></q-item-section>
          <q-item-section>Вставить</q-item-section>
          <q-item-section side>Ctrl+V</q-item-section>
        </q-item>
        <q-item clickable v-close-popup :disable="!selectionCount" @click="$emit('duplicate')">
          <q-item-section avatar><q-icon name="file_copy" /></q-item-section>
          <q-item-section>Дублировать</q-item-section>
          <q-item-section side>Ctrl+D</q-item-section>
        </q-item>
        <q-item clickable v-close-popup @click="$emit('select-all')">
          <q-item-section avatar><q-icon name="select_all" /></q-item-section>
          <q-item-section>Выделить всё</q-item-section>
          <q-item-section side>Ctrl+A</q-item-section>
        </q-item>
        <q-separator />
        <q-item clickable v-close-popup :disable="!selectionCount" @click="$emit('delete')">
          <q-item-section avatar><q-icon name="delete" color="negative" /></q-item-section>
          <q-item-section>Удалить</q-item-section>
          <q-item-section side>Delete</q-item-section>
        </q-item>
      </q-list>
    </q-btn-dropdown>

    <!-- Вид -->
    <q-btn-dropdown flat no-caps label="Вид" class="menu-btn" content-class="menu-dropdown">
      <q-list dense class="menu-list">
        <q-item clickable v-close-popup @click="$emit('toggle-grid')">
          <q-item-section avatar><q-icon :name="showGrid ? 'check' : 'grid_on'" /></q-item-section>
          <q-item-section>Сетка</q-item-section>
        </q-item>
        <q-item clickable v-close-popup @click="$emit('toggle-snap')">
          <q-item-section avatar><q-icon :name="snapEnabled ? 'check' : 'control_point'" /></q-item-section>
          <q-item-section>Привязка</q-item-section>
        </q-item>
        <q-item clickable v-close-popup @click="$emit('toggle-dark')">
          <q-item-section avatar><q-icon :name="dark ? 'check' : 'dark_mode'" /></q-item-section>
          <q-item-section>Тёмная тема</q-item-section>
        </q-item>
        <q-separator />
        <q-item clickable v-close-popup @click="$emit('zoom-in')">
          <q-item-section avatar><q-icon name="zoom_in" /></q-item-section>
          <q-item-section>Приблизить</q-item-section>
        </q-item>
        <q-item clickable v-close-popup @click="$emit('zoom-out')">
          <q-item-section avatar><q-icon name="zoom_out" /></q-item-section>
          <q-item-section>Отдалить</q-item-section>
        </q-item>
        <q-item clickable v-close-popup @click="$emit('zoom-fit')">
          <q-item-section avatar><q-icon name="fit_screen" /></q-item-section>
          <q-item-section>Вписать всё</q-item-section>
        </q-item>
        <q-separator />
        <q-item clickable v-close-popup @click="$emit('show-components')">
          <q-item-section avatar><q-icon name="widgets" /></q-item-section>
          <q-item-section>Панель компонентов</q-item-section>
        </q-item>
        <q-item clickable v-close-popup @click="$emit('show-layers')">
          <q-item-section avatar><q-icon name="layers" /></q-item-section>
          <q-item-section>Панель слоёв</q-item-section>
        </q-item>
      </q-list>
    </q-btn-dropdown>

    <!-- Инструменты -->
    <q-btn-dropdown flat no-caps label="Инструменты" class="menu-btn" content-class="menu-dropdown">
      <q-list dense class="menu-list">
        <q-item v-for="t in tools" :key="t.value" clickable v-close-popup @click="$emit('tool', t.value)">
          <q-item-section avatar>
            <q-icon :name="tool === t.value ? 'check' : t.icon" />
          </q-item-section>
          <q-item-section>{{ t.label }}</q-item-section>
          <q-item-section side>{{ t.key }}</q-item-section>
        </q-item>
        <q-separator />
        <q-item clickable v-close-popup :disable="!selectionCount" @click="$emit('rotate')">
          <q-item-section avatar><q-icon name="rotate_right" /></q-item-section>
          <q-item-section>Повернуть на 90°</q-item-section>
          <q-item-section side>Shift+R</q-item-section>
        </q-item>
        <q-item clickable v-close-popup :disable="selectionCount < 2" @click="$emit('group')">
          <q-item-section avatar><q-icon name="workspaces" /></q-item-section>
          <q-item-section>Группировать</q-item-section>
          <q-item-section side>Ctrl+G</q-item-section>
        </q-item>
        <q-item clickable v-close-popup :disable="!selectionCount" @click="$emit('ungroup')">
          <q-item-section avatar><q-icon name="call_split" /></q-item-section>
          <q-item-section>Разгруппировать</q-item-section>
          <q-item-section side>Ctrl+Shift+G</q-item-section>
        </q-item>
        <q-separator />
        <q-item clickable v-close-popup :disable="selectionCount < 2" @click="$emit('align', 'left')">
          <q-item-section avatar><q-icon name="align_horizontal_left" /></q-item-section>
          <q-item-section>Выровнять по левому краю</q-item-section>
        </q-item>
        <q-item clickable v-close-popup :disable="selectionCount < 2" @click="$emit('align', 'center')">
          <q-item-section avatar><q-icon name="align_horizontal_center" /></q-item-section>
          <q-item-section>Выровнять по центру</q-item-section>
        </q-item>
        <q-item clickable v-close-popup :disable="selectionCount < 2" @click="$emit('align', 'right')">
          <q-item-section avatar><q-icon name="align_horizontal_right" /></q-item-section>
          <q-item-section>Выровнять по правому краю</q-item-section>
        </q-item>
        <q-item clickable v-close-popup :disable="selectionCount < 2" @click="$emit('align', 'top')">
          <q-item-section avatar><q-icon name="align_vertical_top" /></q-item-section>
          <q-item-section>Выровнять по верху</q-item-section>
        </q-item>
        <q-item clickable v-close-popup :disable="selectionCount < 2" @click="$emit('align', 'middle')">
          <q-item-section avatar><q-icon name="align_vertical_center" /></q-item-section>
          <q-item-section>Выровнять по середине</q-item-section>
        </q-item>
        <q-item clickable v-close-popup :disable="selectionCount < 2" @click="$emit('align', 'bottom')">
          <q-item-section avatar><q-icon name="align_vertical_bottom" /></q-item-section>
          <q-item-section>Выровнять по низу</q-item-section>
        </q-item>
        <q-item clickable v-close-popup :disable="selectionCount < 3" @click="$emit('distribute', 'h')">
          <q-item-section avatar><q-icon name="horizontal_distribute" /></q-item-section>
          <q-item-section>Распределить по горизонтали</q-item-section>
        </q-item>
        <q-item clickable v-close-popup :disable="selectionCount < 3" @click="$emit('distribute', 'v')">
          <q-item-section avatar><q-icon name="vertical_distribute" /></q-item-section>
          <q-item-section>Распределить по вертикали</q-item-section>
        </q-item>
      </q-list>
    </q-btn-dropdown>

    <!-- Провода -->
    <q-btn-dropdown flat no-caps label="Провода" class="menu-btn" content-class="menu-dropdown">
      <q-list dense class="menu-list">
        <q-item clickable v-close-popup @click="$emit('wire-numbering')">
          <q-item-section avatar><q-icon name="pin" /></q-item-section>
          <q-item-section>Нумерация проводов…</q-item-section>
        </q-item>
        <q-item clickable v-close-popup @click="$emit('wire-table')">
          <q-item-section avatar><q-icon name="table_chart" /></q-item-section>
          <q-item-section>Таблица проводов…</q-item-section>
        </q-item>
        <q-separator />
        <q-item clickable v-close-popup :disable="!selectionCount" @click="$emit('renumber-selected')">
          <q-item-section avatar><q-icon name="format_list_numbered" /></q-item-section>
          <q-item-section>Перенумеровать выделенные</q-item-section>
        </q-item>
        <q-item clickable v-close-popup :disable="!selectionCount" @click="$emit('clear-wire-numbers')">
          <q-item-section avatar><q-icon name="backspace" /></q-item-section>
          <q-item-section>Очистить номера выделенных</q-item-section>
        </q-item>
        <q-item clickable v-close-popup @click="$emit('toggle-wire-labels')">
          <q-item-section avatar><q-icon :name="showWireLabels ? 'check' : 'visibility_off'" /></q-item-section>
          <q-item-section>Показать/скрыть номера</q-item-section>
        </q-item>
        <q-separator />
        <q-item clickable v-close-popup :disable="!selectionCount" @click="$emit('merge-common-node')">
          <q-item-section avatar><q-icon name="merge" /></q-item-section>
          <q-item-section>Объединить в общий узел</q-item-section>
        </q-item>
        <q-item clickable v-close-popup :disable="!selectionCount" @click="$emit('split-common-node')">
          <q-item-section avatar><q-icon name="call_split" /></q-item-section>
          <q-item-section>Разъединить общий узел</q-item-section>
        </q-item>
      </q-list>
    </q-btn-dropdown>

    <!-- Аппараты -->
    <q-btn-dropdown flat no-caps label="Аппараты" class="menu-btn" content-class="menu-dropdown">
      <q-list dense class="menu-list">
        <q-item clickable v-close-popup @click="$emit('device-table')">
          <q-item-section avatar><q-icon name="devices" /></q-item-section>
          <q-item-section>Таблица аппаратов…</q-item-section>
        </q-item>
        <q-item clickable v-close-popup @click="$emit('device-numbering')">
          <q-item-section avatar><q-icon name="format_list_numbered" /></q-item-section>
          <q-item-section>Маркировка аппаратов…</q-item-section>
        </q-item>
        <q-separator />
        <q-item clickable v-close-popup @click="$emit('device-create')">
          <q-item-section avatar><q-icon name="add_circle" /></q-item-section>
          <q-item-section>Создать аппарат…</q-item-section>
        </q-item>
        <q-item clickable v-close-popup @click="$emit('device-create-template')">
          <q-item-section avatar><q-icon name="inventory_2" /></q-item-section>
          <q-item-section>Шаблон аппарата…</q-item-section>
        </q-item>
        <q-separator />
        <q-item clickable v-close-popup :disable="!selectionCount" @click="$emit('device-rename-selected')">
          <q-item-section avatar><q-icon name="edit" /></q-item-section>
          <q-item-section>Переименовать выделенные</q-item-section>
        </q-item>
        <q-item clickable v-close-popup :disable="!selectionCount" @click="$emit('device-select-all-parts')">
          <q-item-section avatar><q-icon name="select_all" /></q-item-section>
          <q-item-section>Выделить все части аппарата</q-item-section>
        </q-item>
      </q-list>
    </q-btn-dropdown>

    <!-- Настройки -->
    <q-btn-dropdown flat no-caps label="Настройки" class="menu-btn" content-class="menu-dropdown">
      <q-list dense class="menu-list">
        <q-item clickable v-close-popup @click="$emit('settings')">
          <q-item-section avatar><q-icon name="grid_on" /></q-item-section>
          <q-item-section>Сетка и привязка…</q-item-section>
        </q-item>
        <q-separator />
        <q-item clickable v-close-popup @click="$emit('create-component')">
          <q-item-section avatar><q-icon name="add_box" /></q-item-section>
          <q-item-section>Создать компонент…</q-item-section>
        </q-item>
        <q-item clickable v-close-popup @click="$emit('show-components')">
          <q-item-section avatar><q-icon name="widgets" /></q-item-section>
          <q-item-section>Библиотека компонентов</q-item-section>
        </q-item>
        <q-item clickable v-close-popup @click="$emit('show-layers')">
          <q-item-section avatar><q-icon name="layers" /></q-item-section>
          <q-item-section>Слои</q-item-section>
        </q-item>
      </q-list>
    </q-btn-dropdown>

    <!-- Справка -->
    <q-btn-dropdown flat no-caps label="Справка" class="menu-btn" content-class="menu-dropdown">
      <q-list dense class="menu-list">
        <q-item clickable v-close-popup @click="$emit('help')">
          <q-item-section avatar><q-icon name="keyboard" /></q-item-section>
          <q-item-section>Горячие клавиши</q-item-section>
        </q-item>
        <q-item clickable v-close-popup @click="$emit('about')">
          <q-item-section avatar><q-icon name="info" /></q-item-section>
          <q-item-section>О программе</q-item-section>
        </q-item>
      </q-list>
    </q-btn-dropdown>

    <q-space />
    <span class="title">Схемодельник</span>
  </div>
</template>

<script setup>
defineProps({
  dark: { type: Boolean, default: false },
  showGrid: { type: Boolean, default: true },
  snapEnabled: { type: Boolean, default: true },
  tool: { type: String, default: 'select' },
  selectionCount: { type: Number, default: 0 },
  canUndo: { type: Boolean, default: false },
  canRedo: { type: Boolean, default: false },
  showWireLabels: { type: Boolean, default: true },
});

defineEmits([
  'new', 'import', 'save', 'export-json', 'export-svg', 'export-png',
  'undo', 'redo', 'copy', 'paste', 'duplicate', 'select-all', 'delete',
  'toggle-grid', 'toggle-snap', 'toggle-dark',
  'zoom-in', 'zoom-out', 'zoom-fit', 'show-components', 'show-layers',
  'tool', 'rotate', 'group', 'ungroup', 'align', 'distribute',
  'settings', 'create-component', 'help', 'about',
  'wire-numbering', 'wire-table', 'renumber-selected', 'clear-wire-numbers',
  'toggle-wire-labels', 'merge-common-node', 'split-common-node',
  'device-table', 'device-create', 'device-create-template', 'device-numbering',
  'device-rename-selected', 'device-select-all-parts',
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
.menu-bar {
  display: flex;
  align-items: center;
  gap: 2px;
  padding: 2px 8px;
  background: #ffffff;
  border-bottom: 1px solid #e2e8f0;
  color: #0f172a;
  min-height: 34px;
}

.menu-bar.theme-dark {
  background: #252526;
  border-color: #3a3a3a;
  color: #e5e7eb;
}

.brand {
  display: flex;
  align-items: center;
  gap: 5px;
  font-weight: 700;
  font-size: 13px;
  color: #1d4ed8;
  margin-right: 10px;
  white-space: nowrap;
}

.theme-dark .brand {
  color: #93c5fd;
}

.menu-btn {
  font-size: 12px;
  min-height: 28px;
}

.menu-list {
  min-width: 260px;
}

.title {
  font-size: 14px;
  color: #94a3b8;
  white-space: nowrap;
}
</style>
