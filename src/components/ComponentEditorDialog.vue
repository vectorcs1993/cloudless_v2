<template>
  <SymbolEditor
    :model-value="modelValue"
    :mode="mode"
    :component-data="componentData"
    :builtin-type="builtinType"
    :can-reset="canReset"
    :dark="dark"
    @update:model-value="(v) => $emit('update:modelValue', v)"
    @save="(payload) => $emit('save', payload)"
    @reset="(type) => $emit('reset', type)"
  />
</template>

<script setup>
import SymbolEditor from './SymbolEditor.vue';

defineProps({
  modelValue: { type: Boolean, default: false },
  mode: { type: String, default: 'create' },
  componentData: { type: Object, default: null },
  builtinType: { type: String, default: '' },
  canReset: { type: Boolean, default: false },
  dark: { type: Boolean, default: false },
});

defineEmits(['update:modelValue', 'save', 'reset']);
</script>
