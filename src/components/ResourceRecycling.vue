<script setup lang="ts">
import { computed, ref } from 'vue'
import GameIcon from './GameIcon.vue'
import { inventoryItemDefinition } from '../game/catalog'
import { inventoryQuantity, resourceRecyclingIssue, resourceRecyclingValue, storageCapacity, storageUsed } from '../game/engine'
import type { GameState, InventoryItem } from '../game/types'

const props = defineProps<{ game: GameState; resource: InventoryItem }>()
defineEmits<{ cancel: []; confirm: [quantity: number] }>()
const def = computed(() => inventoryItemDefinition(props.resource)!)
const stock = computed(() => inventoryQuantity(props.game, props.resource))
const quantity = ref<number | string>(Math.min(def.value.pack, Math.floor(stock.value)))
const amount = computed(() => Number(quantity.value))
const issue = computed(() => resourceRecyclingIssue(props.game, props.resource, amount.value))
const refund = computed(() => resourceRecyclingValue(props.resource, amount.value))
</script>

<template>
  <button class="modal-close icon-button" aria-label="取消出售" @click="$emit('cancel')"><GameIcon name="close" /></button>
  <h2 id="modal-title">出售{{ def.name }}</h2>
  <p class="modal-story small">按灾前基础单价的 50% 返还回响，合计向下取整。不消耗行动。</p>
  <div class="recycle-quantity">
    <label for="recycle-quantity">出售数量 <span>现有 {{ stock }} {{ def.unit }}</span></label>
    <div class="recycle-quantity-controls">
      <input id="recycle-quantity" v-model.number="quantity" type="number" inputmode="numeric" min="1" :max="Math.floor(stock)" step="1" :aria-invalid="!!issue" aria-describedby="resource-recycle-note" />
      <button class="secondary-button" @click="quantity = Math.max(1, Math.floor(stock / 2))">一半</button>
      <button class="secondary-button" @click="quantity = Math.floor(stock)">全部</button>
    </div>
  </div>
  <div class="advance-summary" aria-live="polite">
    <div><span>剩余{{ def.name }}</span><strong>{{ issue ? '—' : `${stock - amount} ${def.unit}` }}</strong></div>
    <div><span>腾出仓容</span><strong>{{ issue ? '—' : `${amount} 格` }}</strong></div>
    <div><span>出售后仓储</span><strong>{{ issue ? '—' : `${storageUsed(game) - amount} / ${storageCapacity(game)}` }}</strong></div>
    <div><span>返还回响</span><strong>{{ issue ? '—' : `+${refund}` }}</strong></div>
  </div>
  <p id="resource-recycle-note" class="recycle-note" :class="{ danger: issue }">{{ issue || '出售后立即从仓库扣除所选数量。' }}</p>
  <div class="modal-actions">
    <button class="secondary-button" @click="$emit('cancel')">取消</button>
    <button class="primary-button" :disabled="!!issue" @click="$emit('confirm', amount)">确认出售</button>
  </div>
</template>
