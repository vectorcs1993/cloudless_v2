<template>
  <q-dialog :model-value="modelValue" @update:model-value="(v) => emit('update:modelValue', v)">
    <q-card :dark="dark" style="min-width: 360px; max-width: 94vw">
      <q-card-section>
        <div class="text-h6">
          {{ dialogTitle }}
        </div>
        <div v-if="initial?.templateId && mode !== 'create-template-select'" class="text-caption text-grey">
          Шаблон: {{ getTemplateName(initial.templateId) }}
        </div>
      </q-card-section>

      <q-card-section class="q-gutter-sm">
        <!-- Выбор шаблона (только для режима create-template-select) -->
        <PanelSelect v-if="mode === 'create-template-select'" :dark="dark"
          v-model="selectedTemplateId" :options="templateOptions"
          option-label="label" option-value="value" emit-value map-options
          label="Шаблон аппарата" clearable />

        <PanelInput v-model="bco" :dark="dark" autofocus
          :label="mode === 'rename' ? 'Новое БЦО' : 'БЦО'"
          :hint="mode === 'rename' ? 'Позиционное обозначение' : 'Позиционное обозначение, например KM1'"
          :autofocus="mode !== 'create-template-select'"
          @keyup.enter="confirm" />
        <PanelInput v-model="name" :dark="dark" label="Наименование"
          :autofocus="mode === 'create-template-select'"
          @keyup.enter="confirm" />
        <q-checkbox v-if="mode === 'create'" v-model="placeAll" :dark="dark"
          label="Разместить все части шаблона" />
        <div v-if="error" class="text-caption text-negative">{{ error }}</div>
      </q-card-section>

      <q-card-actions align="right">
        <PanelButton label="Отмена" v-close-popup />
        <PanelButton :label="mode === 'create-template-select' ? 'Далее' : 'OK'" @click="confirm" />
      </q-card-actions>
    </q-card>
  </q-dialog>
</template>

<script setup>
import { ref, watch, computed } from 'vue';
import { getAllDeviceTemplates } from '../pages/DeviceLibrary.js';
import PanelButton from './PanelButton.vue';
import PanelInput from './PanelInput.vue';
import PanelSelect from './PanelSelect.vue';

const props = defineProps({
  modelValue: { type: Boolean, default: false },
  mode: { type: String, default: 'create' },
  initial: { type: Object, default: null },
  dark: { type: Boolean, default: false },
});

const emit = defineEmits(['update:modelValue', 'save']);

const bco = ref('');
const name = ref('');
const placeAll = ref(false);
const error = ref('');
const selectedTemplateId = ref('');

const templateOptions = computed(() => {
  return getAllDeviceTemplates().map((t) => ({
    value: t.templateId,
    label: t.name,
  }));
});

const dialogTitle = computed(() => {
  switch (props.mode) {
    case 'rename': return 'Переименовать аппарат';
    case 'create-template-select': return 'Новый аппарат — выбор шаблона';
    default: return 'Новый аппарат';
  }
});

function getTemplateName(templateId) {
  const tpl = getAllDeviceTemplates().find((t) => t.templateId === templateId);
  return tpl?.name || templateId;
}

function load() {
  bco.value = props.initial?.bco || '';
  name.value = props.initial?.name || '';
  placeAll.value = props.initial?.placeAll === true;
  selectedTemplateId.value = props.initial?.templateId || '';
  error.value = '';
}

watch(() => props.modelValue, (open) => {
  if (open) load();
});
watch(() => props.initial, () => {
  if (props.modelValue) load();
});

function confirm() {
  // Режим выбора шаблона — переходим к заполнению
  if (props.mode === 'create-template-select') {
    if (!selectedTemplateId.value) {
      error.value = 'Выберите шаблон';
      return;
    }
    error.value = '';
    // Emit с templateId для перехода к заполнению БЦО
    emit('save', {
      templateId: selectedTemplateId.value,
      bco: '',
      name: '',
      placeAll: false,
      step: 'template-selected',
    });
    return;
  }

  const safeBco = String(bco.value || '').trim();
  if (!safeBco) {
    error.value = 'БЦО не может быть пустым';
    return;
  }
  error.value = '';
  emit('save', {
    bco: safeBco,
    name: String(name.value || '').trim(),
    placeAll: placeAll.value,
  });
}
</script>
