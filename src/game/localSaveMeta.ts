import { saveKey } from './persistence'

// Metadata for the local save slot. The raw save value stays untouched so older
// builds and the existing readers keep working.
export interface LocalSaveMeta {
  // When this local save was written, in milliseconds.
  savedAt: number
  // True when a session that could not sync to the cloud wrote it.
  pending: boolean
  // The cloud marker this save descends from: the save it mirrors, or the last
  // cloud save the session had before it started saving locally. Null when the
  // local save never came from the cloud.
  base: string | null
}

const metaKey = (cheatMode: boolean) => `${saveKey(cheatMode)}-meta`

// The stored value is untrusted input.
export function readLocalSaveMeta(cheatMode: boolean): LocalSaveMeta | null {
  try {
    const meta = JSON.parse(localStorage.getItem(metaKey(cheatMode)) ?? 'null') as Partial<LocalSaveMeta> | null
    if (!meta || typeof meta !== 'object' || Array.isArray(meta)) return null
    if (typeof meta.savedAt !== 'number' || !Number.isFinite(meta.savedAt)) return null
    if (typeof meta.pending !== 'boolean') return null
    if (meta.base !== null && (typeof meta.base !== 'string' || !meta.base.length || meta.base.length > 256)) return null
    return { savedAt: meta.savedAt, pending: meta.pending, base: meta.base }
  } catch { return null }
}

export function writeLocalSaveMeta(cheatMode: boolean, meta: LocalSaveMeta | null) {
  try {
    if (meta) localStorage.setItem(metaKey(cheatMode), JSON.stringify(meta))
    else localStorage.removeItem(metaKey(cheatMode))
  } catch { /* Metadata is best effort; storage may be unavailable. */ }
}
