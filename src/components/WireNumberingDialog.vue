<template>
  <q-dialog :model-value="modelValue" :dark="dark" @update:model-value="(v) => $emit('update:modelValue', v)">
    <q-card class="numbering-card" :class="{ 'theme-dark': dark }" :dark="dark">
      <q-card-section class="row items-center">
        <div class="text-h6">Нумерация проводов</div>
        <q-space />
        <q-btn dense flat icon="close" @click="$emit('update:modelValue', false)" />
      </q-card-section>

      <q-separator />

      <q-card-section class="numbering-body">
        <div class="section-title">Параметры</div>
        <div class="grid2">
          <q-select :dark="dark" dense outlined v-model="settings.mode" :options="NUMBERING_MODES"
            option-label="label" option-value="value" emit-value map-options label="Режим" />
          <q-select :dark="dark" dense outlined v-model="settings.order" :options="ORDER_MODES"
            option-label="label" option-value="value" emit-value map-options label="Порядок обхода" />
          <q-select :dark="dark" dense outlined v-model="settings.reset" :options="RESET_MODES"
            option-label="label" option-value="value" emit-value map-options label="Сброс нумерации" />
          <q-select :dark="dark" dense outlined v-model="settings.conflictPolicy" :options="CONFLICT_POLICIES"
            option-label="label" option-value="value" emit-value map-options label="Конфликты" />
          <q-select :dark="dark" dense outlined v-model="settings.scope" :options="scopeOptions"
            option-label="label" option-value="value" emit-value map-options label="Область" />
          <q-input :dark="dark" dense outlined type="number" v-model.number="settings.start" label="Начальный номер" />
          <q-input :dark="dark" dense outlined type="number" v-model.number="settings.step" label="Шаг" />
          <q-input :dark="dark" dense outlined type="number" v-model.number="settings.padding" label="Ширина (нули)" />
          <q-input :dark="dark" dense outlined v-model="settings.prefix" label="Префикс" />
          <q-input :dark="dark" dense outlined v-model="settings.suffix" label="Суффикс" />
          <q-input :dark="dark" dense outlined v-model="settings.separator" label="Разделитель" />
          <q-input :dark="dark" dense outlined v-model="settings.template" label="Шаблон"
            :error="!templateValid" :error-message="templateError" />
          <q-input :dark="dark" dense outlined type="number" v-model.number="settings.fontSize" label="Размер шрифта" />
        </div>
        <div class="toggles">
          <q-toggle :dark="dark" v-model="settings.preserveExisting" label="Сохранять существующие номера" />
          <q-toggle :dark="dark" v-model="settings.fillGaps" label="Заполнять пропуски" />
          <q-toggle :dark="dark" v-model="settings.showLabels" label="Показывать номера на холсте" />
        </div>

        <div class="preview">
          Предпросмотр: <b>{{ preview }}</b>
          <span class="preview-hint">({{ settings.mode === 'perNet' ? 'одна цепь — один номер' : settings.mode }})</span>
        </div>

        <div class="tokens">
          Токены шаблона: {number} {number:03} {prefix} {suffix} {layer} {section} {net} {device} {pin}
          {phase} {potential} {index} {count} {custom:tag}<br>
          Префикс отдельного провода (L1, L2, L3…) задаётся в свойствах провода или в таблице
          и имеет приоритет над префиксом настроек.
        </div>
      </q-card-section>

      <q-separator />

      <q-card-actions align="right">
        <q-btn flat label="Отмена" @click="$emit('update:modelValue', false)" />
        <q-btn color="primary" icon="play_arrow" label="Применить" @click="apply" />
      </q-card-actions>
    </q-card>
  </q-dialog>
</template>

<script setup>
import { computed, ref, watch } from 'vue';
import {
  NUMBERING_MODES,
  RESET_MODES,
  ORDER_MODES,
  CONFLICT_POLICIES,
  normalizeSettings,
  previewNumber,
  validateTemplate,
} from '../pages/WireNumbering.js';

const props = defineProps({
  modelValue: { type: Boolean, default: false },
  dark: { type: Boolean, default: false },
  state: { type: Object, default: null },
  selectionCount: { type: Number, default: 0 },
  activeLayerName: { type: String, default: '' },
});

const emit = defineEmits(['update:modelValue', 'apply']);

const settings = ref(normalizeSettings({}));

const scopeOptions = computed(() => [
  { label: 'Весь проект', value: 'all' },
  { label: `Выделенные провода (${props.selectionCount})`, value: 'selection' },
  { label: `Активный слой${props.activeLayerName ? `: ${props.activeLayerName}` : ''}`, value: 'layer' },
]);

const preview = computed(() => previewNumber(settings.value, settings.value.start, {
  layer: props.activeLayerName,
}));

const templateValid = computed(() => validateTemplate(settings.value.template).ok);
const templateError = computed(() => {
  const result = validateTemplate(settings.value.template);
  return result.ok ? '' : `Неизвестные токены: ${result.unknown.join(', ')}`;
});

watch(() => props.modelValue, (open) => {
  if (!open) return;
  settings.value = normalizeSettings(props.state?.settings || {});
});

function apply() {
  emit('apply', {
    settings: normalizeSettings(settings.value),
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

.preview-hint {
  font-size: 11px;
  color: #64748b;
}

.tokens {
  font-size: 11px;
  color: #94a3b8;
  line-height: 1.5;
}
</style>
