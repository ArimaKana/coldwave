<script setup lang="ts">
import { computed } from 'vue'
import GameIcon from './GameIcon.vue'
import { EQUIPMENT_DEFS } from '../game/catalog'
import { availableCredits } from '../game/cheats'
import { itemPrice, storageCapacity, storageUsed } from '../game/engine'
import type { ExpeditionItem, GameState } from '../game/types'

const props = defineProps<{ game: GameState; itemId: ExpeditionItem; loadout?: boolean }>()
defineEmits<{ buy: [id: ExpeditionItem] }>()

const item = computed(() => EQUIPMENT_DEFS.find(def => def.id === props.itemId)!)
const price = computed(() => itemPrice(props.game, item.value.price))
const owned = computed(() => !!item.value.limit && props.game.equipment[props.itemId] + item.value.pack > item.value.limit)
const issue = computed(() => {
  if (owned.value) return '已持有'
  if (!props.game.started || props.game.gameOver || props.game.event) return '暂不可购'
  if (availableCredits(props.game) < price.value) return '回响不足'
  if (storageUsed(props.game) + item.value.pack > storageCapacity(props.game)) return '仓容不足'
  return ''
})
const label = computed(() => owned.value ? `${item.value.name}已持有` : `购买${item.value.name} ×${item.value.pack}，${price.value} 回响`)
</script>

<template>
  <button type="button" class="buy-button" :class="{ 'loadout-buy': loadout }"
    :aria-label="label" :aria-description="issue || undefined" :title="issue || label" :disabled="!!issue" @click="$emit('buy', itemId)">
    <template v-if="owned">已持有</template>
    <template v-else>
      <span v-if="loadout">{{ issue || `购买 ${item.pack} ${item.unit}` }}</span>
      <span class="equipment-price"><GameIcon v-if="!loadout" name="credits" :size="14" />{{ price }}<template v-if="loadout"> 回响</template></span>
      <GameIcon v-if="!loadout" name="plus" :size="15" />
    </template>
  </button>
</template>

<style scoped>
.equipment-price { display: inline-flex; align-items: center; gap: 4px; white-space: nowrap; }
.loadout-buy { width: auto; min-height: 32px; padding: 6px 9px; flex-wrap: wrap; gap: 3px 8px; border-radius: 7px; font-size: 11px; white-space: nowrap; }
.loadout-buy:disabled { opacity: 1; color: #8da4b6; background: #162a3b; border-color: var(--line); }
@media (pointer: coarse) {
  .loadout-buy { min-height: 40px; }
}
</style>
