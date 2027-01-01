<script setup lang="ts">
import { computed, onMounted, ref, watch } from 'vue'
import { FAILED_EXTRACTION_HEALTH_LOSS, type RaidWeapon } from '../game/extraction'
import { isFirearm } from '../game/firearms'
import GameIcon from './GameIcon.vue'

const props = defineProps<{ initialPage: 'guide' | 'menu'; touch: boolean; duration: number; weapon: RaidWeapon; hasFirearm: boolean; aimAssist: boolean }>()
const emit = defineEmits<{ resume: []; abandon: []; toggleAimAssist: []; editLayout: [] }>()
const page = ref<'guide' | 'menu' | 'abandon'>(props.initialPage)
const dialog = ref<HTMLDialogElement>()
const heading = ref<HTMLElement>()
const guideButton = ref<HTMLButtonElement>()
const abandonButton = ref<HTMLButtonElement>()
const meleeAction = computed(() => props.weapon === 'axe' ? '挥斧' : '出拳')

function resume() {
  dialog.value?.close()
  emit('resume')
}

function back() {
  if (page.value === 'menu' || props.initialPage === 'guide') resume()
  else page.value = 'menu'
}

onMounted(() => {
  dialog.value?.showModal()
  heading.value?.focus({ preventScroll: true })
})
watch(page, (current, previous) => {
  const target = current === 'menu'
    ? (previous === 'guide' ? guideButton.value : abandonButton.value)
    : heading.value
  target?.focus({ preventScroll: true })
}, { flush: 'post' })
</script>

<template>
  <dialog ref="dialog" class="raid-menu" :class="{ 'with-guide': page === 'guide' }" aria-labelledby="raid-menu-title" aria-describedby="raid-menu-description" @keydown.esc.prevent.stop="!$event.repeat && back()" @cancel.prevent="back">
    <template v-if="page === 'guide'">
      <header class="guide-header">
        <div><h2 id="raid-menu-title" ref="heading" tabindex="-1">手动探索指引</h2><span><GameIcon name="pause" :size="13" />计时已暂停</span></div>
        <p id="raid-menu-description">本次探索限时 <strong>{{ duration / 60 }} 分钟</strong>。搜到物资后，随时可以回到出发点撤离。</p>
      </header>
      <div class="guide-body" tabindex="0" role="region" aria-label="探索操作">
        <ol class="guide-steps">
          <li>
            <span class="guide-icon"><GameIcon name="stock" :size="21" /></span>
            <div><h3>搜刮物资箱与击倒的敌人</h3>
              <p>未知区域笼罩在战争迷雾中，探索后会在右上角雷达留存地形、已发现的彩色物资箱和尚未搜刮的倒地敌人。携带侦察无人机可高空透视掩体开拓视野，轮足机器人可自动提供火力支援。<template v-if="touch">用左摇杆走到箱子或倒地敌人旁，长按搜刮按钮</template><template v-else>用 <kbd>WASD</kbd> 走到箱子或倒地敌人旁，按住 <kbd>E</kbd></template>，直到物资进入背包。搜到的同口径弹夹与急救包可立即投入使用。</p>
            </div>
          </li>
          <li>
            <span class="guide-icon combat"><GameIcon :name="isFirearm(weapon) ? 'weapon' : weapon" :size="21" /></span>
            <div><h3>遇敌时可以绕开</h3>
              <p>掩体能挡住敌人的视线，步行比冲刺安静。枪声只会惊动听得到的敌人。敌对幸存者和狼会提醒附近的同类，熊各自行动。</p>
              <p v-if="touch">左摇杆轻推步行，推到底冲刺。<template v-if="isFirearm(weapon)">点「开火」朝当前方向射击，按住拖动可边走边瞄准、连续开火。</template><template v-else>敌人靠近时，点「{{ meleeAction }}」攻击。</template>点「翻滚」可以拉开距离。在备战页或暂停菜单点「自定义键位」，可拖动摇杆和按钮调整位置。</p>
              <p v-else><template v-if="isFirearm(weapon)">移动鼠标瞄准，按左键开火。</template><template v-else>敌人靠近时，按鼠标左键{{ meleeAction }}。</template>按 <kbd>C</kbd> 翻滚可以拉开距离。</p>
              <p>等红圈合拢或攻击快命中时再翻滚。完美闪避返还一半体力消耗，蓝条耗尽前首次命中敌人造成 1.6 倍伤害。</p>
              <p>雷达蓝色菱形指向起点附近的补给，金色菱形标出可选的兽王宝箱。开箱唤醒霜脊兽王，半血后小心横排冰刺。击倒后靠近搜刮，成功撤离才能带回悬赏。</p>
              <p v-if="isFirearm(weapon) && aimAssist">{{ touch ? '辅助瞄准会选中面向方向内、射程内且无遮挡的敌人。' : '准星靠近射程内无遮挡的敌人时，辅助瞄准会微调射击方向。' }}蓝色标记表示已选中，可以在暂停菜单关闭。</p>
            </div>
          </li>
          <li>
            <span class="guide-icon exit"><GameIcon name="extract" :size="21" /></span>
            <div><h3>回到绿色信标，带物资回家</h3>
              <p>回到雷达上的绿圈，<template v-if="touch">长按撤离按钮</template><template v-else>按住 <kbd>F</kbd></template>直到撤离完成。倒计时归零时，圈内也会自动撤离。</p>
            </div>
          </li>
        </ol>
        <p class="guide-risk"><GameIcon name="warning" :size="15" />倒下、放弃或超时仍在圈外，都会丢失随身装备和搜到的物资。</p>
      </div>
      <footer class="guide-footer">
        <small v-if="initialPage === 'guide'">途中可在暂停菜单重看</small>
        <button class="primary-button" @click="back">{{ initialPage === 'guide' ? '开始探索' : '返回暂停菜单' }}<GameIcon :name="initialPage === 'guide' ? 'right' : 'back'" :size="16" /></button>
      </footer>
    </template>
    <section v-else class="raid-pause-card">
      <GameIcon :name="page === 'abandon' ? 'warning' : 'pause'" :size="30" />
      <h2 id="raid-menu-title" ref="heading" tabindex="-1">{{ page === 'abandon' ? '确定放弃探索？' : '探索已暂停' }}</h2>
      <p id="raid-menu-description">{{ page === 'abandon' ? `放弃会立即撤回基地，遗失全部携行装备与背包物资，并扣除最多 ${FAILED_EXTRACTION_HEALTH_LOSS} 健康。` : '倒计时与战斗均已暂停。返回出发点才能安全撤离。' }}</p>
      <button class="primary-button full" @click="resume"><GameIcon name="play" :size="17" />继续探索</button>
      <template v-if="page === 'menu'">
        <button v-if="hasFirearm" type="button" class="secondary-button full" :aria-pressed="aimAssist" aria-label="辅助瞄准" @click="emit('toggleAimAssist')"><GameIcon name="focus" :size="17" />辅助瞄准 · {{ aimAssist ? '已开启' : '已关闭' }}</button>
        <button v-if="touch" type="button" class="secondary-button full" @click="emit('editLayout')"><GameIcon name="move" :size="17" />自定义键位</button>
        <button ref="guideButton" class="secondary-button full" @click="page = 'guide'"><GameIcon name="journal" :size="17" />玩法指引</button>
        <button ref="abandonButton" class="text-button danger" @click="page = 'abandon'">放弃本次探索</button>
      </template>
      <div v-else class="modal-actions"><button class="secondary-button" @click="back">取消</button><button class="danger-button" @click="emit('abandon')">确认放弃</button></div>
    </section>
  </dialog>
</template>

<style scoped>
.raid-menu {
  --edge-x: max(14px, env(safe-area-inset-left), env(safe-area-inset-right));
  --edge-y: max(12px, env(safe-area-inset-top), env(safe-area-inset-bottom));
  width: 390px;
  max-width: calc(100% - 2 * var(--edge-x));
  max-height: calc(var(--viewport-height) - 2 * var(--edge-y));
  margin: auto;
  padding: 0;
  border: 1px solid #476074;
  border-radius: 14px;
  color: #dceaf2;
  background: #102333;
  box-shadow: 0 24px 80px #020a1099;
}
.raid-menu::backdrop { background: #05121caa; backdrop-filter: blur(3px); }
.raid-menu h2 { color: #eff6fa; font-size: 22px; line-height: 1.4; }
.raid-menu h2:focus { outline: none; }
.raid-menu.with-guide[open] { display: flex; flex-direction: column; width: 480px; overflow: hidden; }
.guide-header, .guide-footer { flex: none; padding: 18px 22px; }
.guide-header { border-bottom: 1px solid #91b6cb2b; background: linear-gradient(110deg, #1b3a4b, #132a3a); }
.guide-header > div, .guide-footer { display: flex; align-items: center; justify-content: space-between; gap: 10px; }
.guide-header span { display: inline-flex; flex-shrink: 0; align-items: center; gap: 4px; color: #afd2dd; font-size: 11px; }
.guide-header p, .guide-steps p { color: #b6cbd6; font-size: 13px; line-height: 1.75; }
.guide-header p { margin-top: 6px; }
.guide-header strong { color: #edf5f8; white-space: nowrap; }
.guide-body { min-height: 0; overflow-y: auto; overscroll-behavior: contain; padding: 18px 22px; }
.guide-body:focus-visible { outline: 2px solid var(--accent); outline-offset: -3px; }
.guide-steps { display: grid; gap: 16px; margin: 0; padding: 0; list-style: none; }
.guide-steps li { display: grid; grid-template-columns: auto 1fr; align-items: start; gap: 12px; }
.guide-icon { display: grid; place-items: center; width: 36px; height: 36px; border: 1px solid #87c6dd44; border-radius: 8px; color: #9bddf1; background: #173647; }
.guide-icon.combat { border-color: #cba26544; color: #e2bd86; background: #343332; }
.guide-icon.exit { border-color: #87cfa244; color: #9adbb5; background: #1b3635; }
.guide-steps h3 { margin-bottom: 3px; font-size: 15px; font-weight: 600; }
.guide-steps kbd { padding: 0 4px; border: 1px solid #7893a466; border-radius: 4px; color: #e3f1f8; background: #203a4b; font: 600 12px/1.4 ui-monospace, monospace; }
.guide-risk { display: flex; align-items: baseline; gap: 7px; margin-top: 17px; color: #d9b899; font-size: 12px; line-height: 1.65; }
.guide-risk svg { align-self: flex-start; flex-shrink: 0; margin-top: 2px; }
.guide-footer { padding-block: 12px; border-top: 1px solid #91b6cb2b; }
.guide-footer small { color: #9bb6c6; line-height: 1.5; }
.guide-footer button { flex-shrink: 0; margin-left: auto; }
.raid-pause-card { padding: 26px; text-align: center; }
.raid-pause-card > svg { color: #a9d5e7; }
.raid-pause-card h2 { margin: 12px 0; }
.raid-pause-card p { margin-bottom: 20px; color: #b6cbd6; font-size: 13px; line-height: 1.75; }
.raid-pause-card > .secondary-button { margin-top: 8px; }
.raid-pause-card > .text-button { margin-top: 12px; }
@media (max-width: 420px), (max-height: 540px) {
  .guide-header, .guide-body, .guide-footer { padding: 12px 15px; }
  .guide-steps { gap: 12px; }
  .guide-steps li { gap: 9px; }
}
</style>
