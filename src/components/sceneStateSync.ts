import { toRaw, watch } from 'vue'
import type { GameState } from '../game/types'

interface SceneStateTarget {
  sync(state: GameState): void
  updateState(state: GameState): void
  setRoomFinishes(finishes: GameState['roomFinishes']): void
}

/** Watch visual inputs separately from the player's frequent position updates. */
export function watchSceneState(game: () => GameState, scene: () => SceneStateTarget | undefined) {
  const stopVisual = watch(() => {
    const state = game()
    return [state.day, state.heating, state.floorHeating, state.powerPlantOnline, state.resources.fuel, state.floors, state.rooms, state.removedWalls, state.buildings, state.survivors, state.pets, state.playerAppearance]
  }, () => scene()?.sync(toRaw(game())), { deep: true })
  const stopPosition = watch(() => {
    const state = game()
    // Do not traverse state here: the raw reference already observes in-place
    // changes to runtime flags, resources and other nonvisual game fields.
    return [state, state.player.x, state.player.z]
  }, () => scene()?.updateState(toRaw(game())))
  const stopFinishes = watch(() => game().roomFinishes, finishes => scene()?.setRoomFinishes(toRaw(finishes)), { deep: true })
  return () => { stopVisual(); stopPosition(); stopFinishes() }
}
