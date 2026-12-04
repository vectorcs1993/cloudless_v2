<template>
  <div :class="['panel-input-root', { 'panel-input--dark': dark }]">
    <q-input
      :dark="dark"
      dense
      outlined
      :label="label"
      :type="type"
      :model-value="modelValue"
      :placeholder="placeholder"
      :step="step"
      :min="min"
      :max="max"
      :class="['panel-input', { 'panel-input--textarea': type === 'textarea' }, { 'panel-input--no-label': !label }]"
      v-bind="$attrs"
      @update:model-value="(v) => $emit('update:modelValue', v)"
      @change="(v) => $emit('change', v)"
    >
      <template v-for="(_, slotName) in Object.keys($slots || {})" #[slotName]="slotData">
        <slot :name="slotName" v-bind="slotData" />
      </template>
    </q-input>
  </div>
</template>

<script setup>
defineProps({
  label: { type: String, default: '' },
  modelValue: { type: [String, Number], default: '' },
  type: { type: String, default: 'text' },
  placeholder: { type: String, default: '' },
  step: { type: [String, Number], default: undefined },
  min: { type: [String, Number], default: undefined },
  max: { type: [String, Number], default: undefined },
  dark: { type: Boolean, default: false },
});

defineEmits(['update:modelValue', 'change']);
</script>

<style scoped>
.panel-input-root {
  width: 100%;
}

/* ===== Общие переменные ===== */
.panel-input {
  --pi-font-size: 13px;
  --pi-min-height: 34px;
  --pi-radius: 6px;
  --pi-padding: 0 10px;
}

/* ===== Светлая тема (по умолчанию) ===== */
.panel-input-root:not(.panel-input--dark) .panel-input {
  --pi-label-color: #64748b;
  --pi-input-color: #0f172a;
  --pi-border: rgba(148, 163, 184, 0.3);
  --pi-bg: #ffffff;
  --pi-hover-border: rgba(37, 99, 235, 0.4);
  --pi-focus-border: #2563eb;
  --pi-focus-ring: rgba(37, 99, 235, 0.2);
}

/* ===== Тёмная тема ===== */
.panel-input-root.panel-input--dark .panel-input {
  --pi-label-color: #94a3b8;
  --pi-input-color: #e5e7eb;
  --pi-border: rgba(148, 163, 184, 0.2);
  --pi-bg: #2d2d30;
  --pi-hover-border: rgba(96, 165, 250, 0.4);
  --pi-focus-border: #60a5fa;
  --pi-focus-ring: rgba(96, 165, 250, 0.2);
}

/* ===== Control ===== */
.panel-input :deep(.q-field__control) {
  min-height: var(--pi-min-height);
  border-radius: var(--pi-radius);
  padding: var(--pi-padding);
  background: var(--pi-bg);
}

.panel-input :deep(.q-field__control) {
  border-color: var(--pi-border);
  transition: border-color 0.15s;
}

.panel-input :deep(.q-field__control:hover) {
  border-color: var(--pi-hover-border);
}

.panel-input :deep(.q-field--focused .q-field__control) {
  border-color: var(--pi-focus-border);
  box-shadow: 0 0 0 2px var(--pi-focus-ring);
}

/* ===== Label ===== */
.panel-input :deep(.q-field__label) {
  font-size: var(--pi-font-size);
  color: var(--pi-label-color);
}

.panel-input :deep(.q-field--focused .q-field__label),
.panel-input :deep(.q-field--filled .q-field__label) {
  color: var(--pi-focus-border);
}

/* ===== Native input ===== */
.panel-input :deep(.q-field__native),
.panel-input :deep(.q-field__input) {
  font-size: var(--pi-font-size);
  color: var(--pi-input-color);
  line-height: 1.4;
}

.panel-input :deep(.q-field__marginal) {
  color: var(--pi-label-color);
}

.panel-input :deep(.q-field__append) {
  padding-left: 4px;
  color: var(--pi-label-color);
}

/* ===== Textarea ===== */
.panel-input--textarea {
  --pi-min-height: 70px;
}

.panel-input--textarea :deep(.q-field__control) {
  min-height: var(--pi-min-height);
}

.panel-input--textarea :deep(.q-field__native) {
  min-height: var(--pi-min-height);
  resize: vertical;
}
</style>
