import type { CloudSaveFailure } from './cloudSave'

const DIAGNOSTIC_KEY = 'coldwave-cloud-save-failure-v1'

// The panel keeps the latest failure across reloads so a player can report it
// after the session that produced it. The stored value is untrusted input.
export function readCloudSaveFailure(): CloudSaveFailure | null {
  try {
    const failure = JSON.parse(localStorage.getItem(DIAGNOSTIC_KEY) ?? 'null') as Partial<CloudSaveFailure> | null
    if (!failure || typeof failure !== 'object' || Array.isArray(failure)) return null
    if (typeof failure.at !== 'string' || typeof failure.errorName !== 'string' || typeof failure.errorMessage !== 'string') return null
    if (failure.operation !== 'autosave' && failure.operation !== 'load') return null
    return { ...failure } as CloudSaveFailure
  } catch { return null }
}

export function writeCloudSaveFailure(failure: CloudSaveFailure | null) {
  try {
    if (failure) localStorage.setItem(DIAGNOSTIC_KEY, JSON.stringify(failure))
    else localStorage.removeItem(DIAGNOSTIC_KEY)
  } catch { /* Diagnostics are best effort; storage may be unavailable. */ }
}

export const CLOUD_FAILURE_NOTICE_INTERVAL_MS = 30_000

// Cloud writes retry on every change, so one notice per interval keeps a
// persistent failure visible without a toast for every autosave. Zero means no
// notice has been shown yet, or the last write succeeded and reset the timer.
export function cloudFailureNoticeDue(lastNoticeAt: number, now = Date.now()) {
  if (lastNoticeAt <= 0) return true
  return now - lastNoticeAt >= CLOUD_FAILURE_NOTICE_INTERVAL_MS
}
