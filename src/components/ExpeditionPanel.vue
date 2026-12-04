<script setup lang="ts">
import { computed } from 'vue'
import GameIcon from './GameIcon.vue'
import { EQUIPMENT_DEFS, RESOURCE_DEFS } from '../game/catalog'
import { AMMO_DEFS, armedFirearm, stockedFirearm, type AmmoId } from '../game/firearms'
import { DANGER_LABELS, EXPEDITION_ENCOUNTERS, type ScavengeReport } from '../game/expeditions'
import type { ExpeditionItem } from '../game/types'

const props = defineProps<{ cold: boolean; encounterChance: number; equipment: Record<ExpeditionItem, number>; report: ScavengeReport | null }>()
defineEmits<{ shop: [] }>()
const resourceNames = Object.fromEntries(RESOURCE_DEFS.map(r => [r.id, r.name]))
const hasGun = computed(() => !!stockedFirearm(props.equipment))
const hasArmedGun = computed(() => !!armedFirearm(props.equipment))
const ammoLabel = (id?: AmmoId) => id ? AMMO_DEFS[id].name : '弹夹'
</script>

<template>
  <section v-if="report" class="expedition-result" aria-label="本次搜寻结果" aria-live="polite">
    <div class="expedition-result-location">本次目的地 · {{ report.location.name }}</div>
    <header><strong>{{ report.encounter?.name ?? '平安归来' }}</strong><span class="danger-badge" :class="report.encounter?.danger ?? 'safe'">{{ report.encounter ? DANGER_LABELS[report.encounter.danger] : '安全' }}</span></header>
    <p>{{ report.encounter?.description ?? '这次搜寻没有遇到危险，所有装备均已带回。' }}</p>
    <div v-if="report.encounter" class="expedition-damage">
      <span>原始损伤 <b>{{ report.encounter.damage }}</b></span>
      <span v-if="report.armorReduction">护甲减免 <b>{{ report.armorReduction }}</b></span>
      <span>枪械减免 <b>{{ report.weaponReduction }}</b></span>
      <span>急救减免 <b>{{ report.aidReduction }}</b></span>
      <span class="danger">健康 <b>−{{ report.healthLost }}</b></span>
    </div>
    <p v-if="report.encounter && !report.encounter.mitigable" class="expedition-note">此类危险无法减伤，未消耗弹夹或急救包。</p>
    <p v-else-if="report.encounter" class="expedition-note">消耗：{{ ammoLabel(report.ammoItem) }} {{ report.ammoUsed }} 夹 · 急救包 {{ report.firstAidUsed }} 包</p>
    <div class="expedition-loot"><GameIcon name="stock" :size="15" /><span>{{ resourceNames[report.resource] }} +{{ report.found }} · 回响 +{{ report.credits }}</span></div>
    <p v-if="report.leftBehind" class="expedition-note">仓容不足，{{ report.leftBehind }} 份物资未能带回。</p>
  </section>
  <section class="expedition-preparation" aria-label="外出准备">
    <header><h3>外出准备</h3><button class="text-button" @click="$emit('shop')">补充装备<GameIcon name="arrow" :size="14" /></button></header>
    <div class="expedition-equipment">
      <div v-for="item in EQUIPMENT_DEFS" :key="item.id"><GameIcon :name="item.icon" :size="18" /><span>{{ item.name }}</span><strong>{{ equipment[item.id] }} {{ item.unit }}</strong></div>
    </div>
    <p v-if="cold && !hasArmedGun" class="expedition-note">{{ hasGun ? '持有枪械缺少对应弹夹，无法提供减伤。' : '尚未持有枪械，可在商店购买。' }}</p>
    <p>{{ cold ? `当前地点每次搜寻有 ${Math.round(encounterChance * 100)}% 概率遇险。装备自动携带，遇袭时先结算防弹衣减伤，再使用枪械和急救包。` : '备灾期在附近街区搜寻安全，不消耗装备。可以提前为寒潮准备防护物资。' }}</p>
    <details class="expedition-risks">
      <summary>灾后危险等级与防护规则</summary>
      <div v-for="encounter in EXPEDITION_ENCOUNTERS" :key="encounter.id" class="expedition-risk-row">
        <span class="danger-badge" :class="encounter.danger">{{ DANGER_LABELS[encounter.danger] }}</span><span>{{ encounter.name }}</span><strong>−{{ encounter.damage }}</strong><small>{{ encounter.mitigable ? '可减伤' : '无法减伤' }}</small>
      </div>
      <p>数值为未防护时的健康损失。防弹衣可减免 30% 战斗损伤。持有任一枪械及对应弹夹时消耗 1 夹，减免 50% 损伤。急救包每次消耗 1 包，再减免剩余损伤的 50%，减伤量向下取整。手动探索撤离失败会遗失携行枪械与弹夹。</p>
    </details>
    <p class="expedition-note">陷阱、极端天气无法由枪械或急救包减伤，也不会消耗它们。药品用于回家后的主动治疗。</p>
  </section>
</template>
