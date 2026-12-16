export const SCOPE = 'https://www.googleapis.com/auth/drive.file'
export type Session = { token: string; expires: number }
export function isFreshSession(session?: Session): session is Session {
  return Boolean(session && typeof session.token === 'string' && session.token && session.expires > Date.now() + 5000)
}
type Response = { access_token?: string; expires_in?: number | string; error?: string; scope?: string }
type Client = { requestAccessToken(options: { prompt: string }): void }
type Identity = {
  initTokenClient(options: {
    client_id: string; scope: string; include_granted_scopes: boolean
    callback: (response: Response) => void; error_callback: (error: { type: string }) => void
  }): Client
}
declare global {
  interface Window { google?: { accounts: { oauth2: Identity } } }
}
let script: Promise<void> | undefined
export function loadIdentity() {
  if (window.google) return Promise.resolve()
  script ??= new Promise<void>((resolve, reject) => {
    const element = document.createElement('script')
    element.src = 'https://accounts.google.com/gsi/client'
    element.async = true
    element.onload = () => resolve()
    element.onerror = () => { script = undefined; element.remove(); reject(new Error('Google sign-in could not load. Try again online.')) }
    document.head.append(element)
  })
  return script
}
export function authorize(clientId: string): Promise<Session> {
  return new Promise((resolve, reject) => {
    const service = window.google?.accounts.oauth2
    if (!service) return reject(new Error('Google sign-in is still loading. Try again.'))
    const client = service.initTokenClient({
      client_id: clientId, scope: SCOPE, include_granted_scopes: false,
      callback(response) {
        if (!response.access_token || !response.scope?.split(/\s+/).includes(SCOPE)) {
          reject(new Error('Google Drive access is required to open your private tracker.'))
          return
        }
        resolve({ token: response.access_token, expires: Date.now() + Number(response.expires_in || 3600) * 1000 })
      },
      error_callback: () => reject(new Error('Authorization did not finish. Allow the Google popup and try again.')),
    })
    client.requestAccessToken({ prompt: '' })
  })
}
export class ApiError extends Error {
  constructor(public status: number, message: string) { super(message) }
}
export function googleRequest(session: Session, invalid: () => void) {
  return async function request<T>(url: string, init: RequestInit = {}): Promise<T> {
    if (!isFreshSession(session)) {
      invalid()
      throw new ApiError(401, 'Your Google session expired. Reconnect to continue.')
    }
    let response: globalThis.Response
    try {
      response = await fetch(url, {
        ...init, cache: 'no-store', signal: AbortSignal.timeout(20000),
        headers: { Authorization: 'Bearer ' + session.token, 'Content-Type': 'application/json' },
      })
    } catch {
      throw new ApiError(0, 'Google could not be reached. Sync before retrying a save.')
    }
    if (response.ok) return (response.status === 204 ? undefined : await response.json()) as T
    const payload = await response.json().catch(() => ({})) as { error?: { status?: string; errors?: { reason: string }[] } }
    if (response.status === 401) {
      invalid()
      throw new ApiError(401, 'Google authorization expired. Reconnect to continue.')
    }
    if (response.status === 429 || payload.error?.status === 'RESOURCE_EXHAUSTED' || payload.error?.errors?.some(e => e.reason.includes('RateLimit'))) {
      throw new ApiError(429, 'Google is limiting requests. Wait briefly, then sync again.')
    }
    if (response.status === 403) throw new ApiError(403, 'Google denied workbook access. Check the authorized account, API setup, and file permissions.')
    throw new ApiError(response.status, 'Google could not complete the request (HTTP ' + response.status + ').')
  }
}
