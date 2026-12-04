<script setup lang="ts">
import { POWER_PLANT_VISITS_REQUIRED } from '../game/power'
import type { GameState } from '../game/types'
import GameIcon from './GameIcon.vue'

defineProps<{ game: GameState }>()
defineEmits<{ restart: [] }>()
</script>

<template>
  <section class="plant-progress" aria-label="发电厂供电进度" aria-live="polite">
    <GameIcon name="action" :size="19" />
    <div v-if="game.powerPlantOnline"><strong>发电厂已接入避难所</strong><small>全屋电器由厂区供电，仍可在此探索。</small></div>
    <div v-else><strong>发电厂探索 {{ game.powerPlantVisits }} / {{ POWER_PLANT_VISITS_REQUIRED }}</strong><small>自动探索归来或手动成功撤离均计 1 次。满 {{ POWER_PLANT_VISITS_REQUIRED }} 次可重启供电。</small></div>
    <button v-if="!game.powerPlantOnline && game.powerPlantVisits >= POWER_PLANT_VISITS_REQUIRED" class="primary-button" @click="$emit('restart')">占领并重启发电厂</button>
  </section>
</template>

<style scoped>
.plant-progress { display: flex; flex-wrap: wrap; align-items: center; gap: 10px; margin: 10px 0; padding: 12px; border: 1px solid var(--line); border-radius: 10px; text-align: left; }
.plant-progress > svg { color: #e4ad62; }
.plant-progress > div { flex: 1 1 160px; }
.plant-progress strong, .plant-progress small { display: block; }
.plant-progress small { margin-top: 3px; color: var(--muted); line-height: 1.5; }
</style>
