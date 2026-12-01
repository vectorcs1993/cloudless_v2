<template>
  <q-dialog :model-value="modelValue" @update:model-value="(v) => emit('update:modelValue', v)">
    <q-card :dark="dark" style="min-width: 720px; max-width: 96vw">
      <q-card-section>
        <div class="text-h6">
          {{ isEditing ? 'Шаблон аппарата' : 'Новый шаблон аппарата' }}
        </div>
        <div v-if="isBuiltin" class="text-caption text-orange">
          Встроенный шаблон будет сохранён как пользовательская копия.
        </div>
      </q-card-section>

      <q-card-section class="q-gutter-sm" style="max-height: 70vh; overflow-y: auto">
        <div class="row q-col-gutter-sm">
          <div class="col-8">
            <q-input v-model="name" :dark="dark" dense outlined label="Наименование аппарата" />
          </div>
          <div class="col-4">
            <q-input v-model="prefix" :dark="dark" dense outlined label="Префикс БЦО"
              hint="Например KM" />
          </div>
        </div>

        <q-select v-model="category" :dark="dark" dense outlined emit-value map-options
          :options="categoryOptions" label="Категория" />

        <q-separator class="q-my-sm" />

        <div class="row items-center justify-between q-mb-sm">
          <div class="text-subtitle2">Части аппарата</div>
          <q-btn dense outline color="primary" icon="add" label="Добавить часть" @click="addPart" />
        </div>

        <q-card v-for="(part, index) in parts" :key="part.partId" :dark="dark" flat bordered class="q-pa-sm q-mb-sm part-card">
          <div class="row q-col-gutter-sm items-center">
            <div class="col-5">
              <q-input v-model="part.name" :dark="dark" dense outlined label="Название части" />
            </div>
            <div class="col-4">
              <q-select v-model="part.symbolId" :dark="dark" dense outlined emit-value map-options
                :options="symbolOptions" label="УГО" @update:model-value="onSymbolChange(part)" />
            </div>
            <div class="col-2">
              <q-select v-model="part.role" :dark="dark" dense outlined emit-value map-options
                :options="roleOptions" label="Роль" />
            </div>
            <div class="col-1">
              <q-btn flat dense icon="delete" color="negative" @click="removePart(index)" />
            </div>
          </div>
          <q-select v-model="part.activePins" :dark="dark" dense outlined multiple use-chips
            :options="pinsFor(part.symbolId)" label="Активные выводы" class="q-mt-sm"
            :disable="!part.symbolId" />
        </q-card>

        <div v-if="error" class="text-caption text-negative">{{ error }}</div>
      </q-card-section>

      <q-card-actions align="right">
        <q-btn flat label="Отмена" v-close-popup />
        <q-btn color="primary" label="Сохранить" @click="save" />
      </q-card-actions>
    </q-card>
  </q-dialog>
</template>

<script setup>
import { computed, ref, watch } from 'vue';
import { getAllDefinitions, getDefinition } from '../pages/ComponentLibrary.js';
import {
  createDeviceTemplate,
  updateDeviceTemplate,
  getDeviceTemplate,
} from '../pages/DeviceLibrary.js';

const props = defineProps({
  modelValue: { type: Boolean, default: false },
  templateId: { type: String, default: '' },
  dark: { type: Boolean, default: false },
});

const emit = defineEmits(['update:modelValue', 'saved']);

const name = ref('');
const prefix = ref('KM');
const category = ref('power');
const parts = ref([]);
const error = ref('');
const isBuiltin = ref(false);

const isEditing = computed(() => !!props.templateId);

const categoryOptions = [
  { label: 'Силовые', value: 'power' },
  { label: 'Управление', value: 'control' },
];

const roleOptions = [
  { label: 'Катушка', value: 'coil' },
  { label: 'Главный контакт', value: 'mainContact' },
  { label: 'Вспомогательный контакт', value: 'auxContact' },
];

const symbolOptions = computed(() => getAllDefinitions().map((def) => ({
  label: def.name,
  value: def.type,
})));

function blankPart() {
  return {
    partId: `part_${Date.now()}_${Math.floor(Math.random() * 10000)}`,
    name: 'Новая часть',
    symbolId: '',
    activePins: [],
    role: 'auxContact',
  };
}

function load() {
  const template = props.templateId ? getDeviceTemplate(props.templateId) : null;
  isBuiltin.value = template?.isBuiltin === true;
  name.value = template
    ? (template.isBuiltin ? `${template.name} (копия)` : template.name)
    : 'Новый аппарат';
  prefix.value = template?.defaultBcoPrefix || 'KM';
  category.value = template?.category || 'power';
  parts.value = template?.parts?.length
    ? JSON.parse(JSON.stringify(template.parts))
    : [blankPart()];
  error.value = '';
}

watch(() => props.modelValue, (open) => {
  if (open) load();
});
watch(() => props.templateId, () => {
  if (props.modelValue) load();
});

function pinsFor(symbolId) {
  const def = getDefinition(symbolId);
  if (!def) return [];
  return (def.pins || []).map((p) => String(p.name));
}

function onSymbolChange(part) {
  part.activePins = pinsFor(part.symbolId);
}

function addPart() {
  parts.value.push(blankPart());
}

function removePart(index) {
  parts.value.splice(index, 1);
}

function save() {
  const safeName = String(name.value || '').trim();
  if (!safeName) {
    error.value = 'Укажите наименование аппарата';
    return;
  }
  const validParts = parts.value.filter((p) => p.symbolId);
  if (!validParts.length) {
    error.value = 'Добавьте хотя бы одну часть с выбранным УГО';
    return;
  }
  const data = {
    name: safeName,
    defaultBcoPrefix: String(prefix.value || 'KM').trim() || 'KM',
    category: category.value,
    parts: validParts,
  };

  if (props.templateId && !isBuiltin.value) {
    updateDeviceTemplate(props.templateId, data);
  } else {
    createDeviceTemplate(data);
  }
  error.value = '';
  emit('saved');
  emit('update:modelValue', false);
}
</script>

<style scoped>
.part-card {
  background: rgba(37, 99, 235, 0.04);
}

.part-card.q-dark {
  background: rgba(96, 165, 250, 0.08);
}
</style>
