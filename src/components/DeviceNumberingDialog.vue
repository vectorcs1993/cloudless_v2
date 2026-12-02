<template>
  <q-dialog :model-value="modelValue" :dark="dark" @update:model-value="(v) => $emit('update:modelValue', v)">
    <q-card class="numbering-card" :class="{ 'theme-dark': dark }" :dark="dark">
      <q-card-section class="row items-center">
        <div class="text-h6">Маркировка аппаратов</div>
        <q-space />
        <q-btn dense flat icon="close" @click="$emit('update:modelValue', false)" />
      </q-card-section>

      <q-separator />

      <q-card-section class="numbering-body">
        <div class="section-title">Параметры</div>
        <div class="grid2">
          <q-select :dark="dark" dense outlined v-model="settings.mode" :options="DEVICE_NUMBERING_MODES"
            option-label="label" option-value="value" emit-value map-options label="Режим" />
          <q-select :dark="dark" dense outlined v-model="settings.order" :options="DEVICE_ORDER_MODES"
            option-label="label" option-value="value" emit-value map-options label="Порядок обхода" />
          <q-select :dark="dark" dense outlined v-model="settings.reset" :options="DEVICE_RESET_MODES"
            option-label="label" option-value="value" emit-value map-options label="Сброс нумерации" />
          <q-select :dark="dark" dense outlined v-model="settings.conflictPolicy" :options="DEVICE_CONFLICT_POLICIES"
            option-label="label" option-value="value" emit-value map-options label="Конфликты" />
          <q-select :dark="dark" dense outlined v-model="settings.scope" :options="scopeOptions"
            option-label="label" option-value="value" emit-value map-options label="Область" />
          <PanelInput :dark="dark" type="number" v-model.number="settings.start" label="Начальный номер" />
          <PanelInput :dark="dark" type="number" v-model.number="settings.step" label="Шаг" />
          <PanelInput :dark="dark" type="number" v-model.number="settings.padding" label="Ширина (нули)" />
          <PanelInput :dark="dark" v-model="settings.prefix" label="Префикс по умолчанию" />
          <PanelInput :dark="dark" v-model="settings.suffix" label="Суффикс" />
          <PanelInput :dark="dark" v-model="settings.template" label="Шаблон БЦО"
            :error="!templateValid" :error-message="templateError" />
        </div>
        <div class="toggles">
          <q-toggle :dark="dark" v-model="settings.preserveExisting" label="Сохранять существующие БЦО" />
        </div>

        <div class="preview">
          Предпросмотр: <b>{{ preview }}</b>
        </div>

        <div class="tokens">
          Токены шаблона: {number} {number:03} {prefix} {suffix} {device} {index} {count} {custom:tag}<br>
          Префикс берётся из шаблона аппарата (KM, K, FU и т.д.) или задаётся в настройках.
        </div>
      </q-card-section>

      <q-separator />

      <q-card-actions align="right">
        <PanelButton label="Отмена" @click="$emit('update:modelValue', false)" />
        <PanelButton icon="play_arrow" label="Применить" @click="apply" />
      </q-card-actions>
    </q-card>
  </q-dialog>
</template>

<script setup>
import { computed, ref, watch } from 'vue';
import {
  DEVICE_NUMBERING_MODES,
  DEVICE_ORDER_MODES,
  DEVICE_RESET_MODES,
  DEVICE_CONFLICT_POLICIES,
  normalizeDeviceSettings,
  previewDeviceNumber,
} from '../pages/DeviceNumbering.js';
import { validateTemplate } from '../pages/MarkingCore.js';
import PanelButton from './PanelButton.vue';
import PanelInput from './PanelInput.vue';

const props = defineProps({
  modelValue: { type: Boolean, default: false },
  dark: { type: Boolean, default: false },
  state: { type: Object, default: null },
  selectionCount: { type: Number, default: 0 },
  activeLayerName: { type: String, default: '' },
});

const emit = defineEmits(['update:modelValue', 'apply']);

const settings = ref(normalizeDeviceSettings({}));

const scopeOptions = computed(() => [
  { label: 'Весь проект', value: 'all' },
  { label: `Выделенные аппараты (${props.selectionCount})`, value: 'selection' },
  { label: `Активный слой${props.activeLayerName ? `: ${props.activeLayerName}` : ''}`, value: 'layer' },
]);

const preview = computed(() => previewDeviceNumber(settings.value, settings.value.start, {
  layer: props.activeLayerName,
  templatePrefix: 'KM',
}));

const templateValid = computed(() => validateTemplate(settings.value.template).ok);
const templateError = computed(() => {
  const result = validateTemplate(settings.value.template);
  return result.ok ? '' : `Неизвестные токены: ${result.unknown.join(', ')}`;
});

watch(() => props.modelValue, (open) => {
  if (!open) return;
  settings.value = normalizeDeviceSettings(props.state?.settings || {});
});

function apply() {
  emit('apply', {
    settings: normalizeDeviceSettings(settings.value),
    scope: settings.value.scope,
  });
}
</script>

<style scoped>
.numbering-card {
  width: 780px;
  max-width: 96vw;
  background: #ffffff;
  color: #0f172a;
}

.numbering-card.theme-dark {
  background: #252526;
  color: #e5e7eb;
}

.numbering-card.theme-dark .section-title {
  color: #94a3b8;
}

.numbering-card.theme-dark .preview {
  background: rgba(96, 165, 250, 0.14);
  color: #93c5fd;
}

.numbering-card.theme-dark .preview-hint,
.numbering-card.theme-dark .tokens {
  color: #64748b;
}

.numbering-body {
  max-height: 70vh;
  overflow-y: auto;
  display: flex;
  flex-direction: column;
  gap: 10px;
}

.section-title {
  font-size: 12px;
  font-weight: 700;
  text-transform: uppercase;
  letter-spacing: 0.05em;
  color: #64748b;
}

.grid2 {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 8px;
}

.toggles {
  display: flex;
  flex-wrap: wrap;
  gap: 6px 16px;
}

.preview {
  font-size: 13px;
  padding: 8px 10px;
  border-radius: 6px;
  background: rgba(37, 99, 235, 0.08);
  color: #1d4ed8;
}

.tokens {
  font-size: 11px;
  color: #94a3b8;
  line-height: 1.5;
}
</style>
