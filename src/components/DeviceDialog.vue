<template>
  <q-dialog :model-value="modelValue" @update:model-value="(v) => emit('update:modelValue', v)">
    <q-card :dark="dark" style="min-width: 360px; max-width: 94vw">
      <q-card-section>
        <div class="text-h6">
          {{ mode === 'rename' ? 'Переименовать аппарат' : 'Новый аппарат' }}
        </div>
        <div v-if="initial?.templateId" class="text-caption text-grey">
          Шаблон: {{ initial.templateId }}
        </div>
      </q-card-section>

      <q-card-section class="q-gutter-sm">
        <q-input v-model="bco" :dark="dark" dense outlined autofocus label="БЦО"
          hint="Позиционное обозначение, например KM1" @keyup.enter="confirm" />
        <q-input v-model="name" :dark="dark" dense outlined label="Наименование"
          @keyup.enter="confirm" />
        <q-checkbox v-if="mode === 'create'" v-model="placeAll" :dark="dark"
          label="Разместить все части шаблона" />
        <div v-if="error" class="text-caption text-negative">{{ error }}</div>
      </q-card-section>

      <q-card-actions align="right">
        <q-btn flat label="Отмена" v-close-popup />
        <q-btn color="primary" label="OK" @click="confirm" />
      </q-card-actions>
    </q-card>
  </q-dialog>
</template>

<script setup>
import { ref, watch } from 'vue';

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

function load() {
  bco.value = props.initial?.bco || '';
  name.value = props.initial?.name || '';
  placeAll.value = props.initial?.placeAll === true;
  error.value = '';
}

watch(() => props.modelValue, (open) => {
  if (open) load();
});
watch(() => props.initial, () => {
  if (props.modelValue) load();
});

function confirm() {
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
