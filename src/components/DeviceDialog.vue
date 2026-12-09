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
        <!-- Выбор части аппарата -->
        <div v-if="mode === 'create' && partOptions.length > 0">
          <div class="text-subtitle2 q-mb-xs">Часть для размещения:</div>
          <q-select :dark="dark" dense outlined v-model="selectedPartId" :options="partOptions"
            option-label="label" option-value="value" emit-value map-options
            label="Часть аппарата" clearable />
          <!-- Превью УГО выбранной части -->
          <div v-if="selectedPartId && partPreview" class="part-preview-container">
            <div class="part-preview" v-html="partPreview"></div>
          </div>
        </div>
        <div v-if="error" class="text-caption text-negative">{{ error }}</div>
      </q-card-section>

      <q-card-actions align="right">
        <PanelButton label="Отмена" @click="cancel" />
        <PanelButton :label="mode === 'create-template-select' ? 'Далее' : 'OK'" @click="confirm" />
      </q-card-actions>
    </q-card>
  </q-dialog>
</template>

<script setup>
import { ref, watch, computed } from 'vue';
import { getAllDeviceTemplates } from '../pages/DeviceLibrary.js';
import { getDefinition, getPreviewSVG } from '../pages/ComponentLibrary.js';
import PanelButton from './PanelButton.vue';
import PanelInput from './PanelInput.vue';
import PanelSelect from './PanelSelect.vue';

const props = defineProps({
  modelValue: { type: Boolean, default: false },
  mode: { type: String, default: 'create' },
  initial: { type: Object, default: null },
  dark: { type: Boolean, default: false },
});

const emit = defineEmits(['update:modelValue', 'save', 'cancel']);

const bco = ref('');
const name = ref('');
const error = ref('');
const selectedTemplateId = ref('');
const selectedPartId = ref('');

const templateOptions = computed(() => {
  return getAllDeviceTemplates().map((t) => ({
    value: t.templateId,
    label: t.name,
  }));
});

const partOptions = computed(() => {
  if (props.mode !== 'create' || !props.initial?.templateId) return [];
  const template = getAllDeviceTemplates().find((t) => t.templateId === props.initial.templateId);
  if (!template || !Array.isArray(template.parts)) return [];
  return template.parts.map((p) => ({
    value: p.partId,
    label: p.name,
  }));
});

const partPreview = computed(() => {
  if (!selectedPartId.value || props.mode !== 'create' || !props.initial?.templateId) return '';
  const template = getAllDeviceTemplates().find((t) => t.templateId === props.initial.templateId);
  if (!template || !Array.isArray(template.parts)) return '';
  const part = template.parts.find((p) => p.partId === selectedPartId.value);
  if (!part) return '';
  const def = getDefinition(part.ugoCode);
  if (!def) return '';
  return getPreviewSVG(part.ugoCode);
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
  selectedPartId.value = props.initial?.partId || '';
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
      partId: '',
      step: 'template-selected',
    });
    return;
  }

  const safeBco = String(bco.value || '').trim();
  if (!safeBco) {
    error.value = 'БЦО не может быть пустым';
    return;
  }
  if (props.mode === 'create' && !selectedPartId.value && partOptions.value.length > 0) {
    error.value = 'Выберите часть аппарата';
    return;
  }
  error.value = '';
  emit('save', {
    bco: safeBco,
    name: String(name.value || '').trim(),
    partId: selectedPartId.value,
  });
}

function cancel() {
  emit('cancel');
  emit('update:modelValue', false);
}
</script>

<style scoped>
.part-preview-container {
  margin-top: 8px;
  padding: 8px;
  border: 1px solid #e2e8f0;
  border-radius: 6px;
  background: #f8fafc;
  display: flex;
  justify-content: center;
}
.theme-dark .part-preview-container {
  background: #1e293b;
  border-color: #334155;
}
.part-preview {
  width: 80px;
  height: 50px;
}
.part-preview :deep(svg) {
  width: 100%;
  height: 100%;
  fill: none;
  stroke: #0f172a;
  stroke-width: 2;
  stroke-linecap: round;
  stroke-linejoin: round;
}
.theme-dark .part-preview :deep(svg) {
  stroke: #e2e8f0;
}
</style>
