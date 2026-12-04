<template>
  <q-btn
    dense
    outline
    :size="size"
    :color="color"
    :class="['panel-btn', { 'panel-btn--full': full }]"
    v-bind="$attrs"
    @click="$emit('click', $event)"
  >
    <q-icon v-if="icon" :name="icon" size="14px" />
    <span v-if="label">{{ label }}</span>
  </q-btn>
</template>

<script setup>
defineProps({
  icon: { type: String, default: '' },
  label: { type: String, default: '' },
  color: { type: String, default: 'primary' },
  full: { type: Boolean, default: false },
  size: { type: String, default: 'md' },
});

defineEmits(['click']);
</script>

<style scoped>
.panel-btn {
  min-height: 28px;
  padding: 4px 10px;
  font-size: 11px;
  line-height: 1.3;
  border-radius: 6px;
  gap: 5px;
}

.panel-btn--full {
  width: 100%;
}
</style>
