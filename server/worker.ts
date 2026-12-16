import { SCOPE, type Session } from '../src/google'

const AUTH = '/api/google'
const SESSION = '__Host-slate-session'
const OAUTH = '__Host-slate-oauth'
const DAY = 24 * 60 * 60 * 1000
const SESSION_AGE = 90 * DAY
const OAUTH_AGE = 10 * 60
const GOOGLE_TOKEN_URL = 'https://oauth2.googleapis.com/token'

type SessionRecord = { refreshToken: string; expiresAt: number }
type TokenResponse = { access: Session; refreshToken?: string }
type Credentials = { GOOGLE_CLIENT_ID: string; GOOGLE_CLIENT_SECRET: string }
type SessionStorage = {
  get<T>(key: string): Promise<T | undefined>
  put(key: string, value: SessionRecord): Promise<void>
  delete(key: string): Promise<boolean>
  setAlarm(time: number): Promise<void>
  deleteAlarm(): Promise<void>
}
export type WorkerBindings = {
  GOOGLE_CLIENT_ID?: string
  GOOGLE_CLIENT_SECRET?: string
  GOOGLE_SESSIONS: {
    idFromName(name: string): unknown
    get(id: unknown): { fetch(request: Request): Promise<Response> }
  }
  ASSETS: { fetch(request: Request): Promise<Response> }
}

const privateHeaders = {
  'Cache-Control': 'no-store',
  'Referrer-Policy': 'no-referrer',
  'X-Content-Type-Options': 'nosniff',
}
const json = (body: object, status = 200) => Response.json(body, { status, headers: privateHeaders })
const empty = (status: number) => new Response(null, { status, headers: privateHeaders })
const redirect = (location: string) => new Response(null, { status: 303, headers: { ...privateHeaders, Location: location } })

function cookie(response: Response, name: string, value: string, seconds: number) {
  response.headers.append('Set-Cookie', name + '=' + value + '; Path=/; Max-Age=' + seconds + '; Secure; HttpOnly; SameSite=Lax')
  return response
}
function readCookie(request: Request, name: string) {
  const prefix = name + '='
  return request.headers.get('Cookie')?.split(';').map(part => part.trim()).find(part => part.startsWith(prefix))?.slice(prefix.length)
}
const opaqueId = /^[A-Za-z0-9_-]{43}$/
function base64url(bytes: Uint8Array) {
  return btoa(String.fromCharCode(...bytes)).replaceAll('+', '-').replaceAll('/', '_').replace(/=+$/, '')
}
const randomId = () => base64url(crypto.getRandomValues(new Uint8Array(32)))
async function pkceChallenge(verifier: string) {
  return base64url(new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(verifier))))
}
function configured(env: WorkerBindings): env is WorkerBindings & Credentials {
  return Boolean(env.GOOGLE_CLIENT_ID && env.GOOGLE_CLIENT_SECRET)
}
function sessionObject(env: WorkerBindings, id: string, path: string, init: RequestInit = {}) {
  return env.GOOGLE_SESSIONS.get(env.GOOGLE_SESSIONS.idFromName(id)).fetch(new Request('https://session.internal' + path, init))
}

class GoogleGrantError extends Error {
  constructor(readonly invalidGrant: boolean) { super('Google token exchange failed') }
}

async function googleToken(env: Credentials, grant: Record<string, string>): Promise<TokenResponse> {
  const response = await fetch(GOOGLE_TOKEN_URL, {
    method: 'POST',
    body: new URLSearchParams({
      client_id: env.GOOGLE_CLIENT_ID,
      client_secret: env.GOOGLE_CLIENT_SECRET,
      ...grant,
    }),
    signal: AbortSignal.timeout(12000),
  })
  const data = await response.json().catch(() => null) as {
    error?: string; access_token?: string; refresh_token?: string; expires_in?: number; scope?: string
  } | null
  if (!response.ok) throw new GoogleGrantError(data?.error === 'invalid_grant')
  const seconds = Number(data?.expires_in)
  if (!data?.access_token || !Number.isFinite(seconds) || seconds <= 0 ||
      (data.scope !== undefined && !data.scope.split(/\s+/).includes(SCOPE))) {
    throw new GoogleGrantError(false)
  }
  return {
    access: { token: data.access_token, expires: Date.now() + seconds * 1000 },
    refreshToken: data.refresh_token,
  }
}

/** Durable storage is per browser session. Access tokens are held in memory and can be renewed from Google. */
export class GoogleSession {
  private access?: Session
  private queue: Promise<unknown> = Promise.resolve()
  constructor(private readonly state: { storage: SessionStorage }, private readonly env: Credentials) {}

  private serialize<T>(operation: () => Promise<T>) {
    const result = this.queue.then(operation)
    this.queue = result.catch(() => undefined)
    return result
  }

  private async clear() {
    this.access = undefined
    await this.state.storage.delete('session')
    await this.state.storage.deleteAlarm()
  }

  private async extend(refreshToken: string) {
    const expiresAt = Date.now() + SESSION_AGE
    await this.state.storage.put('session', { refreshToken, expiresAt })
    await this.state.storage.setAlarm(expiresAt)
  }

  alarm() {
    return this.serialize(async () => {
      const record = await this.state.storage.get<SessionRecord>('session')
      if (!record || record.expiresAt <= Date.now()) await this.clear()
      else await this.state.storage.setAlarm(record.expiresAt)
    })
  }

  fetch(request: Request) {
    return this.serialize(async () => {
      const { pathname, searchParams } = new URL(request.url)
      if (pathname === '/create' && request.method === 'POST') {
        const data = await request.json() as Required<TokenResponse>
        await this.extend(data.refreshToken)
        this.access = data.access
        return empty(204)
      }
      if (pathname === '/disconnect' && request.method === 'POST') {
        await this.clear()
        return empty(204)
      }
      if (pathname !== '/token') return empty(404)
      const record = await this.state.storage.get<SessionRecord>('session')
      if (!record || record.expiresAt <= Date.now()) {
        if (record) await this.clear()
        return empty(401)
      }
      let refreshToken = record.refreshToken
      if (searchParams.has('renew') || !this.access || this.access.expires <= Date.now() + 60000) {
        try {
          const next = await googleToken(this.env, { grant_type: 'refresh_token', refresh_token: refreshToken })
          this.access = next.access
          refreshToken = next.refreshToken ?? refreshToken
        } catch (error) {
          if (error instanceof GoogleGrantError && error.invalidGrant) {
            await this.clear()
            return empty(401)
          }
          return json({ error: 'Google could not renew the connection. Try again.' }, 503)
        }
      }
      await this.extend(refreshToken)
      return json({ token: this.access.token, expiresIn: Math.floor((this.access.expires - Date.now()) / 1000) })
    })
  }
}

async function start(env: Credentials, url: URL) {
  const state = randomId()
  const verifier = randomId()
  const authorization = new URL('https://accounts.google.com/o/oauth2/v2/auth')
  authorization.search = new URLSearchParams({
    client_id: env.GOOGLE_CLIENT_ID,
    redirect_uri: url.origin + AUTH + '/callback',
    response_type: 'code',
    scope: SCOPE,
    include_granted_scopes: 'false',
    access_type: 'offline',
    prompt: 'consent',
    state,
    code_challenge: await pkceChallenge(verifier),
    code_challenge_method: 'S256',
  }).toString()
  return cookie(redirect(authorization.href), OAUTH, state + '.' + verifier, OAUTH_AGE)
}

async function callback(request: Request, env: WorkerBindings & Credentials, url: URL) {
  const [state, verifier] = (readCookie(request, OAUTH) ?? '').split('.')
  const finish = (result: string) => cookie(redirect('/?google=' + result), OAUTH, '', 0)
  const code = url.searchParams.get('code')
  if (!opaqueId.test(state) || !opaqueId.test(verifier ?? '') || state !== url.searchParams.get('state')) return finish('expired')
  if (url.searchParams.has('error') || !code) return finish('cancelled')

  try {
    const data = await googleToken(env, {
      code,
      code_verifier: verifier,
      redirect_uri: url.origin + AUTH + '/callback',
      grant_type: 'authorization_code',
    })
    if (!data.refreshToken) return finish('renewal_unavailable')
    const id = randomId()
    const saved = await sessionObject(env, id, '/create', { method: 'POST', body: JSON.stringify(data) })
    if (!saved.ok) return finish('unavailable')
    const previous = readCookie(request, SESSION)
    if (previous && opaqueId.test(previous)) await sessionObject(env, previous, '/disconnect', { method: 'POST' })
    return cookie(finish('connected'), SESSION, id, SESSION_AGE / 1000)
  } catch {
    return finish('unavailable')
  }
}

export default {
  async fetch(request: Request, env: WorkerBindings): Promise<Response> {
    const url = new URL(request.url)
    if (!url.pathname.startsWith(AUTH + '/')) return env.ASSETS.fetch(request)
    if (url.protocol !== 'https:' && url.hostname !== 'localhost' && url.hostname !== '127.0.0.1') return empty(403)
    if (!configured(env)) return json({ error: 'Google sign-in needs to be configured on this host.' }, 503)

    if (request.method === 'GET' && url.pathname === AUTH + '/start') return start(env, url)
    if (request.method === 'GET' && url.pathname === AUTH + '/callback') return callback(request, env, url)

    if (request.method !== 'POST' || request.headers.get('Origin') !== url.origin) return empty(403)
    const id = readCookie(request, SESSION)
    if (url.pathname === AUTH + '/disconnect') {
      try {
        if (id && opaqueId.test(id)) {
          const response = await sessionObject(env, id, '/disconnect', { method: 'POST' })
          if (!response.ok) return json({ error: 'Could not disconnect from Google. Try again.' }, 503)
        }
        return cookie(empty(204), SESSION, '', 0)
      } catch {
        return json({ error: 'Could not disconnect from Google. Try again.' }, 503)
      }
    }
    if (url.pathname === AUTH + '/token') {
      if (!id || !opaqueId.test(id)) return empty(401)
      try {
        const token = await sessionObject(env, id, url.searchParams.has('renew') ? '/token?renew=1' : '/token')
        const response = new Response(token.body, { status: token.status, headers: token.headers })
        if (response.ok) return cookie(response, SESSION, id, SESSION_AGE / 1000)
        return response.status === 401 ? cookie(response, SESSION, '', 0) : response
      } catch {
        return json({ error: 'Google could not renew the connection. Try again.' }, 503)
      }
    }
    return empty(404)
  },
}
