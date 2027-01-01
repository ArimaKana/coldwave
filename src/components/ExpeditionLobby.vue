<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import EquipmentBuyButton from './EquipmentBuyButton.vue'
import PowerPlantProgress from './PowerPlantProgress.vue'
import RaidLayoutEditor from './RaidLayoutEditor.vue'
import GameIcon from './GameIcon.vue'
import { BODY_ARMOR, DEFIBRILLATOR, FIRE_AXE, PROFESSIONS, RECON_DRONE, RESOURCE_DEFS, WHEEL_BOT } from '../game/catalog'
import { DANGER_LABELS } from '../game/expeditions'
import { AMMO_DEFS, FIREARMS, FIREARM_IDS, isFirearm, type AmmoId, type FirearmId } from '../game/firearms'
import { availableActions, availableCredits } from '../game/cheats'
import { EXTRACTION_DURATION, MAX_CARRIED_FIRST_AID, MAX_CARRIED_MAGAZINES, RAID_COMPANION_AMMO, RAID_COMPANION_HEALTH, RAID_WHEELBOT_HEALTH, SURFACE_LOCATIONS, TIMEOUT_HEALTH_LOSS, raidDuration, loadoutSupportNames, loadoutWeaponNames, surfaceLocation, type AutoExploreReport, type RaidLoadout, type SurfaceLocationId } from '../game/extraction'
import type { ExpeditionItem, GameState } from '../game/types'

const props = defineProps<{ game: GameState; location: SurfaceLocationId; report: AutoExploreReport | null; mobile: boolean; suspended: boolean }>()
const emit = defineEmits<{
  updateLocation: [id: SurfaceLocationId]
  close: []
  restartPlant: []
  auto: [id: SurfaceLocationId]
  buy: [id: ExpeditionItem]
  manual: [payload: { locationId: SurfaceLocationId; loadout: RaidLoadout }]
}>()
const extraActions = ref(0)
const stage = ref<'choose' | 'prepare'>('choose')
const layoutEditing = ref(false)
const weapon = ref<RaidLoadout['weapon']>('melee')
const axe = ref(false)
const drone = ref(false)
const wheelbot = ref(false)
const magazines = ref(0)
const firstAid = ref(0)
const bodyArmor = ref(false)
const defibrillator = ref(false)
const companionId = ref<string | null>(null)
const selected = computed(() => surfaceLocation(props.location))
const actions = computed(() => availableActions(props.game))
const actionText = computed(() => props.game.cheatMode ? '不消耗行动' : '1 行动')
const selectedGun = computed(() => isFirearm(weapon.value) ? FIREARMS[weapon.value] : null)
const selectedAmmoId = computed<AmmoId | null>(() => selectedGun.value?.ammo ?? null)
const selectedAmmoDef = computed(() => selectedAmmoId.value ? AMMO_DEFS[selectedAmmoId.value] : null)
const ammoStock = computed(() => selectedAmmoId.value ? props.game.equipment[selectedAmmoId.value] : 0)
const maxMagazines = computed(() => selectedAmmoId.value ? Math.min(MAX_CARRIED_MAGAZINES, ammoStock.value) : 0)
const totalRounds = computed(() => selectedGun.value ? magazines.value * selectedGun.value.magSize : 0)
const maxFirstAid = computed(() => Math.min(MAX_CARRIED_FIRST_AID, props.game.equipment.firstAid))
const companion = computed(() => props.game.survivors.find(person => person.id === companionId.value))
const supportSummary = computed(() => {
  const parts: string[] = []
  const robots = loadoutSupportNames({ drone: drone.value, wheelbot: wheelbot.value })
  if (robots) parts.push(`随行 ${robots}`)
  if (companion.value) parts.push(`伙伴 ${companion.value.name}`)
  return parts.length ? parts.join(' · ') : '独自出发'
})
const visibleReport = computed(() => props.report?.location.id === props.location && props.report.day === props.game.day ? props.report : null)
const minutes = computed(() => raidDuration(extraActions.value) / 60)
const departureCost = computed(() => 1 + extraActions.value)

watch(() => props.location, () => { stage.value = 'choose' })
watch(selectedAmmoId, () => { magazines.value = maxMagazines.value })
watch(maxMagazines, (value, previous) => { magazines.value = magazines.value === previous ? value : Math.min(magazines.value, value) })
watch(maxFirstAid, (value, previous) => { firstAid.value = firstAid.value === previous ? value : Math.min(firstAid.value, value) })
function select(id: SurfaceLocationId) { emit('updateLocation', id); stage.value = 'choose' }
function emptyHands() {
  weapon.value = 'melee'
  axe.value = false
}
function toggleGun(id: FirearmId) {
  weapon.value = weapon.value === id ? 'melee' : id
}
function prepare() {
  emptyHands()
  extraActions.value = 0
  drone.value = false
  wheelbot.value = false
  magazines.value = 0
  firstAid.value = maxFirstAid.value
  bodyArmor.value = props.game.equipment.bodyArmor > 0
  defibrillator.value = false
  companionId.value = null
  stage.value = 'prepare'
}
function depart() {
  if (actions.value < departureCost.value) return
  emit('manual', {
    locationId: props.location,
    loadout: { extraActions: extraActions.value, weapon: weapon.value, axe: axe.value, drone: drone.value, wheelbot: wheelbot.value, bodyArmor: bodyArmor.value, defibrillator: !!companion.value && defibrillator.value, magazines: selectedAmmoId.value ? magazines.value : 0, firstAid: firstAid.value, companionId: companionId.value },
  })
}
function resourceName(id: keyof NonNullable<AutoExploreReport['resources']>) { return RESOURCE_DEFS.find(resource => resource.id === id)?.name ?? id }
function ammoLabel(id?: AmmoId) { return id ? AMMO_DEFS[id].name : '弹夹' }
</script>

<template>
  <div class="expedition-lobby" :class="{ 'choosing-location': stage === 'choose' }">
    <button class="modal-close icon-button" :aria-label="stage === 'prepare' ? '返回区域选择' : '关闭地面探索'" @click="stage === 'prepare' ? stage = 'choose' : $emit('close')"><GameIcon :name="stage === 'prepare' ? 'back' : 'close'" /></button>
    <template v-if="stage === 'choose'">
      <span id="modal-title" hidden>地面探索</span>
      <div class="exploration-mode-grid" role="group" aria-label="探索方式">
        <button class="exploration-mode auto" :disabled="!actions" @click="emit('auto', location)">
          <span class="mode-icon"><GameIcon name="compass" :size="25" /></span>
          <span class="mode-text"><strong>自动探索</strong><small>直接结算收益与遭遇 · {{ actionText }}</small><em>预计物资 {{ selected.supplies }} 份 · {{ selected.credits }} 回响</em></span>
          <GameIcon name="right" :size="18" />
        </button>
        <button class="exploration-mode manual" :disabled="!actions" data-testid="manual-mode" @click="prepare">
          <span class="mode-icon"><GameIcon name="weapon" :size="25" /></span>
          <span class="mode-text"><strong>手动探索</strong><small>选择装备与伙伴 · 实时搜打撤 · {{ actionText }}</small><em>基础 {{ EXTRACTION_DURATION / 60 }} 分钟，可用行动点延长</em></span>
          <GameIcon name="right" :size="18" />
        </button>
      </div>
      <p v-if="!actions" class="modal-story small danger">今日行动已用完，结束这一天后再来。</p>
      <section v-if="visibleReport" class="auto-explore-report" aria-live="polite">
        <header><span><GameIcon :name="visibleReport.encounter ? 'warning' : 'complete'" :size="18" />{{ visibleReport.location.name }} · 自动探索归来</span><small>DAY {{ visibleReport.day }}</small></header>
        <p>{{ visibleReport.encounter?.name ?? '一路平安' }}<template v-if="visibleReport.healthLost"> · 健康 −{{ visibleReport.healthLost }}</template></p>
        <div><span v-if="visibleReport.armorReduction">防弹衣减伤 {{ visibleReport.armorReduction }}</span><span v-for="(amount, id) in visibleReport.resources" :key="id">+{{ amount }} {{ resourceName(id) }}</span><span>+{{ visibleReport.credits }} 回响</span><span v-if="visibleReport.ammoUsed">−{{ visibleReport.ammoUsed }} {{ ammoLabel(visibleReport.ammoItem) }}</span><span v-if="visibleReport.firstAidUsed">−{{ visibleReport.firstAidUsed }} 急救包</span></div>
        <small v-if="visibleReport.leftBehind" class="danger">仓容不足，{{ visibleReport.leftBehind }} 份物资未能带回。</small>
      </section>
      <section class="selected-location-detail">
        <div><span class="eyebrow">{{ DANGER_LABELS[selected.danger] }}区域</span><h3>{{ selected.name }}</h3><p>{{ selected.description }}</p></div>
        <span class="location-specialty"><GameIcon name="stock" :size="15" />{{ selected.specialty }}</span>
      </section>
      <PowerPlantProgress v-if="selected.id === 'powerPlant'" :game="game" @restart="emit('restartPlant')" />
      <div class="surface-location-grid" role="group" aria-label="选择区域">
        <button v-for="location in SURFACE_LOCATIONS" :key="location.id" class="surface-location-card" :class="{ selected: props.location === location.id }" :aria-pressed="props.location === location.id" @click="select(location.id)">
          <span class="surface-location-icon" :style="{ color: location.palette.accent }"><GameIcon :name="location.icon" :size="21" /></span>
          <span><strong>{{ location.name }}</strong><small>{{ DANGER_LABELS[location.danger] }}</small></span>
          <i :class="location.danger"></i>
        </button>
      </div>
    </template>

    <template v-else>
      <header class="prep-heading">
        <div>
          <span class="eyebrow">LOADOUT / {{ selected.name }}</span>
          <h2 id="modal-title">出发前，检查每一件装备。</h2>
        </div>
        <button v-if="mobile" type="button" class="secondary-button" aria-haspopup="dialog" @click="layoutEditing = true">
          <GameIcon name="move" :size="17" />自定义键位
        </button>
      </header>
      <RaidLayoutEditor
        v-if="mobile && layoutEditing"
        :weapon="weapon" :axe="axe" :ammo="totalRounds" :first-aid="firstAid"
        :revive="!!companion && defibrillator" :suspended="suspended"
        @close="layoutEditing = false"
      />
      <ul class="prep-rule" role="list" aria-label="出发信息">
        <li class="prep-rule-stat">
          <span class="prep-rule-label"><GameIcon name="clock" :size="15" />探索时限</span>
          <strong>{{ minutes }}:00</strong>
        </li>
        <li class="prep-rule-stat prep-rule-balance">
          <span class="prep-rule-label"><GameIcon name="credits" :size="15" />余额</span>
          <span><strong>{{ availableCredits(game).toLocaleString() }}</strong> 回响</span>
        </li>
        <li class="prep-rule-note"><GameIcon name="pin" :size="15" /><span>出发点即撤离点</span></li>
        <li class="prep-rule-note"><GameIcon name="action" :size="15" /><span>{{ game.cheatMode ? '不消耗行动' : `共 ${departureCost} 行动` }}</span></li>
      </ul>
      <div class="prep-sections">
        <div class="loadout-stepper">
          <span><GameIcon name="clock" :size="18" />延长探索时间<small>每多花 1 行动，时限增加 1 分钟{{ game.cheatMode ? '' : ` · 剩余 ${actions} 行动` }}</small></span>
          <div><button aria-label="减少探索时间" :disabled="extraActions <= 0" @click="extraActions--"><GameIcon name="minus" :size="16" /></button><strong>+{{ extraActions }} 分钟</strong><button aria-label="增加探索时间" :disabled="departureCost >= actions" @click="extraActions++"><GameIcon name="plus" :size="16" /></button></div>
        </div>
        <section class="prep-section">
          <div class="section-heading"><h3>选择武器</h3><span>默认空手。购买后可选一把枪和一把消防斧。</span></div>
          <div class="weapon-options">
            <div class="weapon-card" :class="{ selected: weapon === 'melee' && !axe }">
              <button class="weapon-choice" :aria-pressed="weapon === 'melee' && !axe" data-testid="select-unarmed" @click="emptyHands">
                <GameIcon name="unarmed" :size="24" />
                <strong>空手</strong>
                <GameIcon v-if="weapon === 'melee' && !axe" class="weapon-check" name="check" :size="17" />
              </button>
            </div>
            <div class="weapon-card" :class="{ selected: axe }">
              <button class="weapon-choice" :aria-pressed="axe" :disabled="!game.equipment.axe" data-testid="select-axe" @click="axe = !axe">
                <GameIcon name="axe" />
                <strong>{{ FIRE_AXE.name }}</strong>
                <GameIcon v-if="axe" class="weapon-check" name="check" :size="17" />
              </button>
              <EquipmentBuyButton v-if="!game.equipment.axe" :game="game" item-id="axe" loadout @buy="emit('buy', $event)" />
            </div>
            <div v-for="id in FIREARM_IDS" :key="id" class="weapon-card" :class="{ selected: weapon === id }">
              <button class="weapon-choice" :aria-pressed="weapon === id" :disabled="!game.equipment[id]" :data-testid="`select-${id}`" @click="toggleGun(id)">
                <GameIcon :name="id" />
                <strong>{{ FIREARMS[id].name }}</strong>
                <small class="weapon-ammo-meta">{{ AMMO_DEFS[FIREARMS[id].ammo].caliber }} · {{ FIREARMS[id].magSize }}发/夹 · 存 {{ game.equipment[FIREARMS[id].ammo] }} 夹</small>
                <GameIcon v-if="weapon === id" class="weapon-check" name="check" :size="17" />
              </button>
              <EquipmentBuyButton v-if="!game.equipment[id]" :game="game" :item-id="id" loadout @buy="emit('buy', $event)" />
            </div>
          </div>
          <div class="loadout-supplies">
            <div class="loadout-stepper" :class="{ inactive: !selectedAmmoId }">
              <span>
                <GameIcon :name="selectedAmmoId ?? 'ammo'" :size="18" />
                {{ selectedAmmoDef ? `携带${selectedAmmoDef.name}` : '携带弹夹' }}
                <small v-if="selectedGun && selectedAmmoDef">库存 {{ ammoStock }} 夹 · 最多 {{ MAX_CARRIED_MAGAZINES }} 夹（{{ selectedGun.magSize }} 发/夹，共 {{ totalRounds }} 发）</small>
                <small v-else>选择枪械后可携带对应弹夹（最多 {{ MAX_CARRIED_MAGAZINES }} 夹）</small>
              </span>
              <div><button aria-label="减少弹夹" :disabled="!selectedAmmoId || magazines <= 0" @click="magazines--"><GameIcon name="minus" :size="16" /></button><strong>{{ magazines }} 夹</strong><button aria-label="增加弹夹" :disabled="!selectedAmmoId || magazines >= maxMagazines" @click="magazines++"><GameIcon name="plus" :size="16" /></button></div>
              <EquipmentBuyButton v-if="selectedAmmoId" :game="game" :item-id="selectedAmmoId" loadout @buy="emit('buy', $event)" />
            </div>
            <div class="loadout-stepper">
              <span><GameIcon name="firstAid" :size="18" />携带急救包<small>库存 {{ game.equipment.firstAid }} · 最多 {{ MAX_CARRIED_FIRST_AID }}</small></span>
              <div><button aria-label="减少急救包" :disabled="firstAid <= 0" @click="firstAid--"><GameIcon name="minus" :size="16" /></button><strong>{{ firstAid }}</strong><button aria-label="增加急救包" :disabled="firstAid >= maxFirstAid" @click="firstAid++"><GameIcon name="plus" :size="16" /></button></div>
              <EquipmentBuyButton :game="game" item-id="firstAid" loadout @buy="emit('buy', $event)" />
            </div>
          </div>
        </section>
        <section class="prep-section support-section">
          <div class="section-heading"><h3>战术机械随行</h3><span>购买后可同时携带，开拓战争迷雾并提供自动火力支援。</span></div>
          <div class="support-options">
            <div class="support-card" :class="{ selected: drone }">
              <button class="support-choice" :aria-pressed="drone" :disabled="!game.equipment.drone" data-testid="select-drone" @click="drone = !drone">
                <span class="support-icon drone"><GameIcon name="drone" :size="23" /></span>
                <span><strong>{{ RECON_DRONE.name }}</strong><small>高空无视掩体开拓视野 · 轻型电弧支援</small></span>
                <GameIcon v-if="drone" name="check" :size="16" />
              </button>
              <EquipmentBuyButton v-if="!game.equipment.drone" :game="game" item-id="drone" loadout @buy="emit('buy', $event)" />
            </div>
            <div class="support-card" :class="{ selected: wheelbot }">
              <button class="support-choice" :aria-pressed="wheelbot" :disabled="!game.equipment.wheelbot" data-testid="select-wheelbot" @click="wheelbot = !wheelbot">
                <span class="support-icon wheelbot"><GameIcon name="wheelbot" :size="23" /></span>
                <span><strong>{{ WHEEL_BOT.name }}</strong><small>{{ RAID_WHEELBOT_HEALTH }} 护甲 · 双联机枪支援 · 报废需重购</small></span>
                <GameIcon v-if="wheelbot" name="check" :size="16" />
              </button>
              <EquipmentBuyButton v-if="!game.equipment.wheelbot" :game="game" item-id="wheelbot" loadout @buy="emit('buy', $event)" />
            </div>
          </div>
        </section>
        <section class="prep-section companion-section">
          <div class="section-heading"><h3>选择伙伴</h3><span>最多 1 人 · 自动跟随协战</span></div>
          <div class="companion-options">
            <button :class="{ selected: companionId === null }" @click="companionId = null"><span class="companion-avatar solo"><GameIcon name="people" :size="21" /></span><span><strong>独自出发</strong><small>不携带伙伴</small></span><GameIcon v-if="companionId === null" name="check" :size="16" /></button>
            <button v-for="person in game.survivors" :key="person.id" :class="{ selected: companionId === person.id }" @click="companionId = person.id"><span class="companion-avatar">{{ person.name.slice(-1) }}</span><span><strong>{{ person.name }}</strong><small>{{ PROFESSIONS[person.profession].name }} · 自动攻击附近敌人</small></span><GameIcon v-if="companionId === person.id" name="check" :size="16" /></button>
            <p v-if="!game.survivors.length" class="empty-companions">避难所还没有可同行的幸存者。收留居民后即可选择伙伴。</p>
          </div>
          <div class="support-options">
            <div class="support-card" :class="{ selected: bodyArmor }">
              <button class="support-choice" :aria-pressed="bodyArmor" :disabled="!game.equipment.bodyArmor" @click="bodyArmor = !bodyArmor">
                <GameIcon :name="BODY_ARMOR.icon" /><span><strong>{{ BODY_ARMOR.name }}</strong><small>穿戴后减免 30% 战斗伤害</small></span><GameIcon v-if="bodyArmor" name="check" :size="16" />
              </button>
              <EquipmentBuyButton v-if="!game.equipment.bodyArmor" :game="game" item-id="bodyArmor" loadout @buy="emit('buy', $event)" />
            </div>
            <div class="support-card" :class="{ selected: companion && defibrillator }">
              <button class="support-choice" :aria-pressed="!!companion && defibrillator" :disabled="!companion || !game.equipment.defibrillator" @click="defibrillator = !defibrillator">
                <GameIcon :name="DEFIBRILLATOR.icon" /><span><strong>{{ DEFIBRILLATOR.name }}</strong><small>{{ companion ? '救起倒地伙伴一次，恢复一半生命' : '选择同行伙伴后可携带' }}</small></span><GameIcon v-if="companion && defibrillator" name="check" :size="16" />
              </button>
              <EquipmentBuyButton v-if="!game.equipment.defibrillator" :game="game" item-id="defibrillator" loadout @buy="emit('buy', $event)" />
            </div>
          </div>
          <div class="loadout-summary"><span>本次携行</span><strong>{{ loadoutWeaponNames({ weapon, axe }) }} · {{ selectedAmmoDef ? `${selectedAmmoDef.name} ${magazines} 夹（${totalRounds} 发）` : '未带弹夹' }} · 急救包 {{ firstAid }}{{ bodyArmor ? ' · 防弹衣' : '' }}{{ companion && defibrillator ? ' · 除颤仪' : '' }}</strong><small>{{ supportSummary }}</small></div>
        </section>
      </div>
      <p class="timeout-warning"><GameIcon name="warning" :size="17" /><span>倒下、放弃或倒计时结束时仍在撤离圈外，会被紧急送回基地，遗失<strong>全部携行装备与背包物资</strong>，并扣除最多 {{ TIMEOUT_HEALTH_LOSS }} 健康。</span></p>
      <p v-if="wheelbot" class="timeout-warning"><GameIcon name="warning" :size="17" /><span>{{ WHEEL_BOT.name }}有 {{ RAID_WHEELBOT_HEALTH }} 点护甲，探索中损毁报废后无法带回，需重新购买。</span></p>
      <p v-if="companion" class="timeout-warning"><GameIcon name="people" :size="17" /><span>{{ companion.name }}有 {{ RAID_COMPANION_HEALTH }} 点生命，自带 {{ RAID_COMPANION_AMMO }} 发子弹和一把消防斧。{{ defibrillator ? '倒地后可靠近长按除颤仪救起。撤离时仍倒地则永久离队。' : '生命归零后永久离队。' }}</span></p>
      <div class="expedition-departure"><button class="secondary-button" @click="stage = 'choose'">返回区域选择</button><button class="primary-button" data-testid="depart-button" :disabled="actions < departureCost" @click="depart"><GameIcon name="extract" :size="17" />进入{{ selected.name }}</button></div>
    </template>
  </div>
</template>
