<script setup lang="ts">
import { DANGER_LABELS, type ExpeditionLocationId, type ExpeditionPlan } from '../game/expeditions'

defineProps<{ modelValue: ExpeditionLocationId; plans: ExpeditionPlan[] }>()
defineEmits<{ 'update:modelValue': [id: ExpeditionLocationId] }>()
</script>

<template>
  <div class="expedition-locations" role="radiogroup" aria-label="选择搜寻地点">
    <label v-for="plan in plans" :key="plan.location.id" class="expedition-location" :class="{ selected: modelValue === plan.location.id, locked: !plan.available }">
      <input type="radio" name="expedition-location" :value="plan.location.id" :checked="modelValue === plan.location.id" :disabled="!plan.available" :aria-label="`${plan.location.name}，${plan.available ? plan.encounterChance ? DANGER_LABELS[plan.location.danger] : '安全' : '寒潮后开放'}`" @change="$emit('update:modelValue', plan.location.id)" />
      <span class="location-heading"><strong>{{ plan.location.name }}</strong><span class="danger-badge" :class="plan.encounterChance ? plan.location.danger : 'safe'">{{ plan.encounterChance ? DANGER_LABELS[plan.location.danger] : '安全' }}</span></span>
      <span v-if="!plan.available" class="location-unlock">第 {{ plan.location.availableFromDay }} 天寒潮到来后开放</span>
    </label>
  </div>
</template>
