<script setup lang="ts">
import { computed } from 'vue'
import GameIcon from './GameIcon.vue'
import { availableActions, availableCredits } from '../game/cheats'
import { surfaceLocation, type SurfaceLocationId } from '../game/extraction'
import { SURFACE_JOBS, type SurfaceJob } from '../game/surfaceJobs'
import type { GameState } from '../game/types'

const props = defineProps<{ game: GameState; locationId: SurfaceLocationId | null; paidJob: SurfaceJob | null }>()
defineEmits<{ work: [job: SurfaceJob]; close: []; shop: [] }>()
const jobs = computed(() => props.locationId ? SURFACE_JOBS.filter(job => job.locationId === props.locationId) : SURFACE_JOBS)
const actions = computed(() => availableActions(props.game))
</script>

<template>
  <button class="modal-close icon-button" aria-label="关闭打工面板" @click="$emit('close')"><GameIcon name="close" /></button>
  <template v-if="paidJob">
    <div class="modal-emblem"><GameIcon name="credits" :size="28" /></div>
    <h2 id="modal-title">工资已到账</h2>
    <p class="work-pay"><strong>+{{ paidJob.wage.toLocaleString() }}</strong> 回响</p>
    <div class="advance-summary">
      <div><span>完成班次</span><strong>{{ paidJob.name }}</strong></div>
      <div><span>当前余额</span><strong>{{ availableCredits(game).toLocaleString() }} 回响</strong></div>
      <div><span>剩余行动</span><strong>{{ actions.toLocaleString() }}</strong></div>
    </div>
    <div class="modal-actions">
      <button class="secondary-button" @click="$emit('close')">返回地面</button>
      <button class="primary-button" @click="$emit('shop')"><GameIcon name="shop" :size="16" />去商店买物资</button>
    </div>
  </template>
  <template v-else>
    <h2 id="modal-title">外出打工</h2>
    <p class="modal-story small">今天还有 {{ actions.toLocaleString() }} 次行动。选好班次，上工后当场领工资。</p>
    <div class="work-list">
      <article v-for="job in jobs" :key="job.locationId">
        <header>
          <GameIcon :name="surfaceLocation(job.locationId).icon" :size="20" />
          <h3>{{ job.name }}</h3>
          <span>{{ surfaceLocation(job.locationId).name }}</span>
        </header>
        <p>{{ job.description }}</p>
        <footer>
          <div><strong>{{ job.wage.toLocaleString() }} 回响</strong><small>{{ game.cheatMode ? 0 : job.actions }} 行动</small></div>
          <button class="primary-button" :disabled="actions < job.actions" :aria-label="`上工 · ${job.name}`" @click="$emit('work', job)">{{ actions < job.actions ? '行动不足' : '上工' }}</button>
        </footer>
      </article>
    </div>
  </template>
</template>

<style scoped>
.work-list { display: grid; gap: 10px; }
.work-list article { padding: 14px 16px; border: 1px solid var(--line); border-radius: 13px; background: #f2f8fc; }
.work-list header, .work-list footer, .work-list footer > div { display: flex; align-items: center; gap: 8px; }
.work-list header svg, .work-list footer strong, .work-pay { color: var(--accent); }
.work-list h3 { font-size: 15px; }
.work-list header span, .work-list small { color: var(--muted); font-size: 11px; }
.work-list header span { margin-left: auto; }
.work-list p { margin: 7px 0 10px; font-size: 12px; line-height: 1.6; color: var(--muted); }
.work-list footer { justify-content: space-between; }
.work-list footer strong { font-size: 14px; }
.work-pay { margin: 12px 0 22px; font-size: 14px; }
.work-pay strong { font-size: 32px; }
</style>
