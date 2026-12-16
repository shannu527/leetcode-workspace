import sessionWorkerUrl from './google-session.worker?sharedworker&url'
import { isFreshSession, type Session } from './google'

const tabKey = 'slate-google-session-tab:' + import.meta.env.VITE_GOOGLE_CLIENT_ID
let connection: { id: string; worker: SharedWorker } | undefined

export type SessionMessage =
  | { type: 'remember'; session: Session }
  | { type: 'restore' }
  | { type: 'forget'; session?: Session }

function storedId() {
  try {
    const id = sessionStorage.getItem(tabKey)
    return id && /^[a-f0-9-]{36}$/.test(id) ? id : undefined
  } catch { return undefined }
}

export function canRestoreGoogleSession() {
  const navigation = performance.getEntriesByType('navigation')[0] as PerformanceNavigationTiming | undefined
  return typeof SharedWorker !== 'undefined' && navigation?.type === 'reload' && Boolean(storedId())
}

function connectWorker(id: string) {
  if (connection?.id === id) return connection.worker
  try {
    // Request a short grace period while Chrome replaces the owning document.
    const options: WorkerOptions & { extendedLifetime: boolean } = {
      name: 'leetcode-google-' + id, type: 'module', extendedLifetime: true,
    }
    const worker = new SharedWorker(sessionWorkerUrl, options)
    connection = { id, worker }
    return worker
  } catch { return undefined }
}

function request(worker: SharedWorker, message: SessionMessage): Promise<Session | true | undefined> {
  return new Promise(resolve => {
    const channel = new MessageChannel()
    function finish(value?: Session | true) {
      window.clearTimeout(timeout)
      channel.port1.close()
      resolve(value)
    }
    const timeout = window.setTimeout(() => finish(), 1500)
    channel.port1.onmessage = (event: MessageEvent<Session | true | undefined>) => finish(event.data)
    try { worker.port.postMessage(message, [channel.port2]) }
    catch {
      channel.port2.close()
      finish()
    }
  })
}

export async function restoreGoogleSession() {
  if (!canRestoreGoogleSession()) return undefined
  const id = storedId()
  const worker = id && connectWorker(id)
  if (!worker) return undefined
  const session = await request(worker, { type: 'restore' })
  return session !== true && isFreshSession(session) ? session : undefined
}

export async function rememberGoogleSession(session: Session) {
  if (typeof SharedWorker === 'undefined') return
  const id = connection?.id ?? crypto.randomUUID()
  const worker = connectWorker(id)
  if (!worker || await request(worker, { type: 'remember', session }) !== true) return
  // Only the random tab identifier survives a reload. The worker holds the token in memory.
  try { sessionStorage.setItem(tabKey, id) } catch { /* In-memory sign-in still works without storage. */ }
}

export function forgetGoogleSession(session?: Session) {
  const worker = connection?.worker
  if (session) {
    if (worker) void request(worker, { type: 'forget', session })
    return
  }
  try { sessionStorage.removeItem(tabKey) } catch { /* Storage may be blocked. */ }
  connection = undefined
  if (worker) void request(worker, { type: 'forget' }).finally(() => worker.port.close())
}
