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
          <q-input :dark="dark" dense outlined type="number" v-model.number="settings.start" label="Начальный номер" />
          <q-input :dark="dark" dense outlined type="number" v-model.number="settings.step" label="Шаг" />
          <q-input :dark="dark" dense outlined type="number" v-model.number="settings.padding" label="Ширина (нули)" />
          <q-input :dark="dark" dense outlined v-model="settings.prefix" label="Префикс по умолчанию" />
          <q-input :dark="dark" dense outlined v-model="settings.suffix" label="Суффикс" />
        </div>
        <div class="toggles">
          <q-toggle :dark="dark" v-model="settings.preserveExisting" label="Сохранять существующие БЦО" />
        </div>

        <div class="preview">
          Предпросмотр: <b>{{ preview }}</b>
        </div>

        <div class="section-title row items-center">
          <span>Профили и шаблоны</span>
          <q-space />
          <q-btn dense flat icon="add" label="Добавить" @click="addProfile" />
          <q-btn dense flat icon="restart_alt" label="Сброс" @click="resetProfiles" />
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
                <q-select :dark="dark" dense outlined v-model="profile.reset" :options="DEVICE_RESET_MODES"
                  option-label="label" option-value="value" emit-value map-options label="Сброс профиля" />
                <q-input :dark="dark" dense outlined v-model="profile.prefix" label="Префикс" />
                <q-input :dark="dark" dense outlined v-model="profile.suffix" label="Суффикс" />
                <q-input :dark="dark" dense outlined type="number" v-model.number="profile.start" label="Старт" />
                <q-input :dark="dark" dense outlined type="number" v-model.number="profile.step" label="Шаг" />
                <q-input :dark="dark" dense outlined type="number" v-model.number="profile.padding" label="Ширина" />
                <q-input :dark="dark" dense outlined
                  :model-value="(profile.matcher.templateIds || []).join(', ')"
                  @update:model-value="(v) => setList(profile, 'templateIds', v)"
                  label="Шаблон (id через запятую)" />
                <q-input :dark="dark" dense outlined
                  :model-value="(profile.matcher.categories || []).join(', ')"
                  @update:model-value="(v) => setList(profile, 'categories', v)"
                  label="Категории (power, control через запятую)" />
                <q-input :dark="dark" dense outlined
                  :model-value="(profile.matcher.prefixes || []).join(', ')"
                  @update:model-value="(v) => setList(profile, 'prefixes', v)"
                  label="Префиксы БЦО (KM, K через запятую)" />
              </div>
              <q-input :dark="dark" dense outlined v-model="profile.template" label="Шаблон БЦО"
                :error="!templateValid(profile)" :error-message="templateError(profile)" />
              <div class="tokens">
                Токены: {number} {number:03} {prefix} {suffix} {device} {index} {count} {custom:tag}<br>
                Префикс берётся из шаблона аппарата (KM, K, FU и т.д.) или задаётся в профиле/настройках.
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
  DEVICE_NUMBERING_MODES,
  DEVICE_ORDER_MODES,
  DEVICE_RESET_MODES,
  DEVICE_CONFLICT_POLICIES,
  normalizeDeviceSettings,
  normalizeDeviceProfiles,
  normalizeDeviceProfile,
  createDefaultDeviceProfile,
  previewDeviceNumber,
} from '../pages/DeviceNumbering.js';
import { validateTemplate } from '../pages/MarkingCore.js';

const props = defineProps({
  modelValue: { type: Boolean, default: false },
  dark: { type: Boolean, default: false },
  state: { type: Object, default: null },
  selectionCount: { type: Number, default: 0 },
  activeLayerName: { type: String, default: '' },
});

const emit = defineEmits(['update:modelValue', 'apply']);

const settings = ref(normalizeDeviceSettings({}));
const profiles = ref(normalizeDeviceProfiles([]));

const profileModeOptions = computed(() => [
  { label: 'Как в настройках', value: null },
  ...DEVICE_NUMBERING_MODES,
]);

const scopeOptions = computed(() => [
  { label: 'Весь проект', value: 'all' },
  { label: `Выделенные аппараты (${props.selectionCount})`, value: 'selection' },
  { label: `Активный слой${props.activeLayerName ? `: ${props.activeLayerName}` : ''}`, value: 'layer' },
]);

const preview = computed(() => previewDeviceNumber(settings.value, profiles.value, settings.value.start, {
  layer: props.activeLayerName,
  templatePrefix: 'KM',
}));

watch(() => props.modelValue, (open) => {
  if (!open) return;
  settings.value = normalizeDeviceSettings(props.state?.settings || {});
  profiles.value = normalizeDeviceProfiles(props.state?.profiles || []);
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
  return previewDeviceNumber(settings.value, [profile], Number(profile.start) || 1, {
    layer: props.activeLayerName,
    templatePrefix: 'KM',
  });
}

function addProfile() {
  const profile = normalizeDeviceProfile({
    id: `dprofile_${Date.now()}_${Math.floor(Math.random() * 1000)}`,
    name: `Профиль ${profiles.value.length + 1}`,
    priority: profiles.value.length,
    template: '{prefix}{number}',
    mode: settings.value.mode,
    reset: settings.value.reset,
  }, profiles.value.length);
  profiles.value.push(profile);
}

function duplicateProfile(profile) {
  const copy = normalizeDeviceProfile({
    ...JSON.parse(JSON.stringify(profile)),
    id: `dprofile_${Date.now()}_${Math.floor(Math.random() * 1000)}`,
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
  profiles.value = normalizeDeviceProfiles([createDefaultDeviceProfile()]);
}

function apply() {
  emit('apply', {
    settings: normalizeDeviceSettings(settings.value),
    profiles: normalizeDeviceProfiles(profiles.value),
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

.profile-preview {
  font-size: 12px;
  color: #475569;
}

.tokens {
  font-size: 11px;
  color: #94a3b8;
  line-height: 1.5;
}

.profile-actions {
  display: flex;
  align-items: center;
  gap: 6px;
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
</style>
