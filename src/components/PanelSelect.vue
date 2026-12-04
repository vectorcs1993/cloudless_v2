<template>
  <div :class="['panel-select-root', { 'panel-select--dark': dark }]">
    <q-select
      :dark="dark"
      dense
      outlined
      :label="label"
      :model-value="modelValue"
      :placeholder="placeholder"
      :class="['panel-select', { 'panel-select--no-label': !label }]"
      v-bind="$attrs"
      @update:model-value="(v) => $emit('update:modelValue', v)"
      @change="(v) => $emit('change', v)"
    >
      <template v-for="(_, slotName) in Object.keys($slots || {})" #[slotName]="slotData">
        <slot :name="slotName" v-bind="slotData" />
      </template>
    </q-select>
  </div>
</template>

<script setup>
defineProps({
  label: { type: String, default: '' },
  modelValue: { type: [String, Number, Array, Object], default: undefined },
  placeholder: { type: String, default: '' },
  dark: { type: Boolean, default: false },
});

defineEmits(['update:modelValue', 'change']);
</script>

<style scoped>
.panel-select-root {
  width: 100%;
}

/* ===== Общие переменные ===== */
.panel-select {
  --ps-font-size: 13px;
  --ps-min-height: 34px;
  --ps-radius: 6px;
  --ps-padding: 0 10px;
}

/* ===== Светлая тема (по умолчанию) ===== */
.panel-select-root:not(.panel-select--dark) .panel-select {
  --ps-label-color: #64748b;
  --ps-input-color: #0f172a;
  --ps-border: rgba(148, 163, 184, 0.3);
  --ps-bg: #ffffff;
  --ps-hover-border: rgba(37, 99, 235, 0.4);
  --ps-focus-border: #2563eb;
  --ps-focus-ring: rgba(37, 99, 235, 0.2);
}

/* ===== Тёмная тема ===== */
.panel-select-root.panel-select--dark .panel-select {
  --ps-label-color: #94a3b8;
  --ps-input-color: #e5e7eb;
  --ps-border: rgba(148, 163, 184, 0.2);
  --ps-bg: #2d2d30;
  --ps-hover-border: rgba(96, 165, 250, 0.4);
  --ps-focus-border: #60a5fa;
  --ps-focus-ring: rgba(96, 165, 250, 0.2);
}

/* ===== Control ===== */
.panel-select :deep(.q-field__control) {
  min-height: var(--ps-min-height);
  border-radius: var(--ps-radius);
  padding: var(--ps-padding);
  background: var(--ps-bg);
}

.panel-select :deep(.q-field__control) {
  border-color: var(--ps-border);
  transition: border-color 0.15s;
}

.panel-select :deep(.q-field__control:hover) {
  border-color: var(--ps-hover-border);
}

.panel-select :deep(.q-field--focused .q-field__control) {
  border-color: var(--ps-focus-border);
  box-shadow: 0 0 0 2px var(--ps-focus-ring);
}

/* ===== Label ===== */
.panel-select :deep(.q-field__label) {
  font-size: var(--ps-font-size);
  color: var(--ps-label-color);
}

.panel-select :deep(.q-field--focused .q-field__label),
.panel-select :deep(.q-field--filled .q-field__label) {
  color: var(--ps-focus-border);
}

/* ===== Native select / input ===== */
.panel-select :deep(.q-field__native),
.panel-select :deep(.q-field__input) {
  font-size: var(--ps-font-size);
  color: var(--ps-input-color);
  line-height: 1.4;
}

.panel-select :deep(.q-field__marginal) {
  color: var(--ps-label-color);
}

.panel-select :deep(.q-field__append) {
  padding-left: 4px;
  color: var(--ps-label-color);
}

/* ===== Option menu (dropdown) ===== */
.panel-select :deep(.q-menu) {
  background: var(--ps-bg);
  color: var(--ps-input-color);
}

.panel-select :deep(.q-item) {
  font-size: var(--ps-font-size);
  color: var(--ps-input-color);
}

.panel-select :deep(.q-item:hover),
.panel-select :deep(.q-item.q-hoverable) {
  background: rgba(37, 99, 235, 0.06);
}

.panel-select :deep(.q-item.q-item__label) {
  color: var(--ps-input-color);
}

.panel-select :deep(.q-item.selected) {
  background: rgba(37, 99, 235, 0.12);
  color: var(--ps-focus-border);
}

/* ===== Dark theme option menu ===== */
.panel-select-root.panel-select--dark :deep(.q-item:hover),
.panel-select-root.panel-select--dark :deep(.q-item.q-hoverable) {
  background: rgba(96, 165, 250, 0.08);
}

.panel-select-root.panel-select--dark :deep(.q-item.selected) {
  background: rgba(96, 165, 250, 0.18);
  color: var(--ps-focus-border);
}

/* ===== Chip (multiple mode) ===== */
.panel-select :deep(.q-chip) {
  font-size: 11px;
  background: rgba(37, 99, 235, 0.12);
  color: #1d4ed8;
}

.panel-select-root.panel-select--dark :deep(.q-chip) {
  background: rgba(96, 165, 250, 0.18);
  color: #93c5fd;
}
</style>
