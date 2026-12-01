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

        <div class="section-title row items-center">
          <span>Профили и шаблоны</span>
          <q-space />
          <q-btn dense flat icon="add" label="Добавить" @click="addProfile" />
          <q-btn dense flat icon="restart_alt" label="Сброс" @click="resetProfiles" />
          <q-btn dense flat icon="file_download" label="JSON" @click="exportProfiles" />
          <q-btn dense flat icon="file_upload" label="Импорт" @click="importProfiles" />
        </div>

        <div class="profiles">
          <q-expansion-item v-for="(profile, index) in profiles" :key="profile.id" dense
            :dark="dark" :label="profile.name" :caption="`приоритет ${profile.priority} · ${profile.template}`"
            :default-opened="index === 0">
            <div class="profile-body">
              <div class="grid2">
                <q-input :dark="dark" dense outlined v-model="profile.name" label="Название" />
                <q-input :dark="dark" dense outlined type="number" v-model.number="profile.priority" label="Приоритет" />
                <q-select :dark="dark" dense outlined v-model="profile.mode" :options="profileModeOptions"
                  option-label="label" option-value="value" emit-value map-options label="Режим профиля" />
                <q-select :dark="dark" dense outlined v-model="profile.reset" :options="RESET_MODES"
                  option-label="label" option-value="value" emit-value map-options label="Сброс профиля" />
                <q-input :dark="dark" dense outlined v-model="profile.prefix" label="Префикс" />
                <q-input :dark="dark" dense outlined v-model="profile.suffix" label="Суффикс" />
                <q-input :dark="dark" dense outlined type="number" v-model.number="profile.start" label="Старт" />
                <q-input :dark="dark" dense outlined type="number" v-model.number="profile.step" label="Шаг" />
                <q-input :dark="dark" dense outlined type="number" v-model.number="profile.padding" label="Ширина" />
                <q-input :dark="dark" dense outlined
                  :model-value="(profile.matcher.layerIds || []).join(', ')"
                  @update:model-value="(v) => setList(profile, 'layerIds', v)"
                  label="Слои (id через запятую)" />
                <q-input :dark="dark" dense outlined
                  :model-value="(profile.matcher.customTags || []).join(', ')"
                  @update:model-value="(v) => setList(profile, 'customTags', v)"
                  label="Метки custom (через запятую)" />
              </div>
              <q-input :dark="dark" dense outlined v-model="profile.template" label="Шаблон"
                :error="!templateValid(profile)" :error-message="templateError(profile)" />
              <div class="tokens">
                Токены: {number} {number:03} {prefix} {suffix} {layer} {section} {net} {device} {pin}
                {phase} {potential} {index} {count} {custom:tag}<br>
                Префикс отдельного провода (L1, L2, L3…) задаётся в свойствах провода или в таблице
                и имеет приоритет над префиксом профиля и настроек.
              </div>
              <div class="profile-preview">
                Пример: <b>{{ profilePreview(profile) || '—' }}</b>
              </div>
              <div class="profile-actions">
                <q-toggle :dark="dark" v-model="profile.enabled" label="Включён" />
                <q-space />
                <q-btn dense flat icon="content_copy" label="Дублировать" @click="duplicateProfile(profile)" />
                <q-btn dense flat icon="delete" color="negative" label="Удалить" @click="removeProfile(profile)" />
              </div>
            </div>
          </q-expansion-item>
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
  normalizeProfiles,
  normalizeProfile,
  createDefaultProfile,
  previewNumber,
  validateTemplate,
} from '../pages/WireNumbering.js';
import { ExportManager } from '../pages/ExportManager.js';

const props = defineProps({
  modelValue: { type: Boolean, default: false },
  dark: { type: Boolean, default: false },
  state: { type: Object, default: null },
  selectionCount: { type: Number, default: 0 },
  activeLayerName: { type: String, default: '' },
});

const emit = defineEmits(['update:modelValue', 'apply']);

const settings = ref(normalizeSettings({}));
const profiles = ref(normalizeProfiles([]));

const profileModeOptions = computed(() => [
  { label: 'Как в настройках', value: null },
  ...NUMBERING_MODES,
]);

const scopeOptions = computed(() => [
  { label: 'Весь проект', value: 'all' },
  { label: `Выделенные провода (${props.selectionCount})`, value: 'selection' },
  { label: `Активный слой${props.activeLayerName ? `: ${props.activeLayerName}` : ''}`, value: 'layer' },
]);

const preview = computed(() => previewNumber(settings.value, profiles.value, settings.value.start, {
  layer: props.activeLayerName,
}));

watch(() => props.modelValue, (open) => {
  if (!open) return;
  settings.value = normalizeSettings(props.state?.settings || {});
  profiles.value = normalizeProfiles(props.state?.profiles || []);
});

function setList(profile, key, value) {
  if (!profile.matcher) profile.matcher = {};
  profile.matcher[key] = String(value || '')
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);
}

function templateValid(profile) {
  return validateTemplate(profile.template).ok;
}

function templateError(profile) {
  const result = validateTemplate(profile.template);
  return result.ok ? '' : `Неизвестные токены: ${result.unknown.join(', ')}`;
}

function profilePreview(profile) {
  if (profile.enabled === false) return '';
  return previewNumber(settings.value, [profile], Number(profile.start) || 1, {
    layer: props.activeLayerName,
  });
}

function addProfile() {
  const profile = normalizeProfile({
    id: `profile_${Date.now()}_${Math.floor(Math.random() * 1000)}`,
    name: `Профиль ${profiles.value.length + 1}`,
    priority: profiles.value.length,
    template: '{prefix}{number}{suffix}',
    mode: settings.value.mode,
    reset: settings.value.reset,
  }, profiles.value.length);
  profiles.value.push(profile);
}

function duplicateProfile(profile) {
  const copy = normalizeProfile({
    ...JSON.parse(JSON.stringify(profile)),
    id: `profile_${Date.now()}_${Math.floor(Math.random() * 1000)}`,
    name: `${profile.name} (копия)`,
  }, profiles.value.length);
  profiles.value.push(copy);
}

function removeProfile(profile) {
  if (profiles.value.length <= 1) {
    resetProfiles();
    return;
  }
  profiles.value = profiles.value.filter((p) => p.id !== profile.id);
}

function resetProfiles() {
  profiles.value = normalizeProfiles([createDefaultProfile()]);
}

function exportProfiles() {
  ExportManager.exportProfilesJSON(profiles.value);
}

function importProfiles() {
  const input = document.createElement('input');
  input.type = 'file';
  input.accept = '.json,application/json';
  input.onchange = async () => {
    const file = input.files?.[0];
    if (!file) return;
    try {
      const data = await ExportManager.readJSONFile(file);
      const list = Array.isArray(data) ? data : data?.profiles;
      if (Array.isArray(list) && list.length) {
        profiles.value = normalizeProfiles(list);
      }
    } catch (e) {
      // Импорт не удался — оставляем текущие профили
    }
  };
  input.click();
}

function apply() {
  emit('apply', {
    settings: normalizeSettings(settings.value),
    profiles: normalizeProfiles(profiles.value),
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

.numbering-card.theme-dark .profile-preview {
  color: #cbd5e1;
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

.profiles {
  display: flex;
  flex-direction: column;
  gap: 6px;
}

.profile-body {
  display: flex;
  flex-direction: column;
  gap: 8px;
  padding: 8px 4px;
}

.tokens {
  font-size: 11px;
  color: #94a3b8;
  line-height: 1.5;
}

.profile-preview {
  font-size: 12px;
  color: #475569;
}

.profile-actions {
  display: flex;
  align-items: center;
  gap: 6px;
}
</style>
