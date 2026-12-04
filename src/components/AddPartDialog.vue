<template>
  <q-dialog :model-value="modelValue" @update:model-value="(v) => emit('update:modelValue', v)">
    <q-card :dark="dark" style="min-width: 420px; max-width: 94vw">
      <q-card-section>
        <div class="text-h6">Добавить часть аппарата</div>
        <div v-if="device" class="text-caption text-grey">
          {{ device.bco }} — {{ device.name || template?.name }}
        </div>
      </q-card-section>

      <q-card-section v-if="template?.parts?.length" class="q-pa-none" style="max-height: 60vh; overflow-y: auto">
        <q-list separator>
          <q-item v-for="part in template.parts" :key="part.partId" clickable v-close-popup
            @click="choose(part)">
            <q-item-section avatar>
              <q-icon name="electrical_services" color="primary" />
            </q-item-section>
            <q-item-section>
              <q-item-label>{{ part.name }}</q-item-label>
              <q-item-label caption>
                Выводы: {{ (part.activePins || []).join(', ') || 'все' }}
                · размещено: {{ countFor(part.partId) }}
              </q-item-label>
            </q-item-section>
            <q-item-section side>
              <q-icon name="add_circle_outline" />
            </q-item-section>
          </q-item>
        </q-list>
      </q-card-section>

      <q-card-section v-else class="text-caption text-grey">
        В шаблоне нет доступных частей.
      </q-card-section>

      <q-card-actions align="right">
        <PanelButton label="Закрыть" v-close-popup />
      </q-card-actions>
    </q-card>
  </q-dialog>
</template>

<script setup>
import PanelButton from './PanelButton.vue';

const props = defineProps({
  modelValue: { type: Boolean, default: false },
  device: { type: Object, default: null },
  template: { type: Object, default: null },
  instances: { type: Array, default: () => [] },
  dark: { type: Boolean, default: false },
});

const emit = defineEmits(['update:modelValue', 'add']);

function countFor(partId) {
  return (props.instances || []).filter((s) => s.partId === partId).length;
}

function choose(part) {
  if (!part) return;
  emit('add', part.partId);
  emit('update:modelValue', false);
}
</script>
