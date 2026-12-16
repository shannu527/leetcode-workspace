import { afterEach, expect, it, vi } from 'vitest'
import { SCOPE } from '../src/google'
import worker, { GoogleSession, type WorkerBindings } from '../server/worker'

const origin = 'https://workspace.example'
const oauthCookie = '__Host-slate-oauth'
const sessionCookie = '__Host-slate-session'
const credentials = { GOOGLE_CLIENT_ID: 'test-client', GOOGLE_CLIENT_SECRET: 'server-only-test-secret' }

function fixture() {
  const objects = new Map<string, { storage: Map<string, unknown>; object: GoogleSession }>()
  const env: WorkerBindings = {
    ...credentials,
    ASSETS: { fetch: async () => new Response('app shell') },
    GOOGLE_SESSIONS: {
      idFromName: name => name,
      get(opaque) {
        const name = String(opaque)
        let instance = objects.get(name)
        if (!instance) {
          const storage = new Map<string, unknown>()
          const state = {
            storage: {
              get: async <T>(key: string) => storage.get(key) as T | undefined,
              put: async (key: string, value: unknown) => { storage.set(key, value) },
              delete: async (key: string) => storage.delete(key),
              setAlarm: async () => {},
              deleteAlarm: async () => {},
            },
          }
          instance = { storage, object: new GoogleSession(state, credentials) }
          objects.set(name, instance)
        }
        return instance.object
      },
    },
  }
  const call = (path: string, options?: RequestInit) => worker.fetch(new Request(origin + path, options), env)
  const post = (path: string, cookie = '') => call(path, { method: 'POST', headers: { Origin: origin, Cookie: cookie } })
  return { call, post, objects }
}
const cookiePair = (response: Response, name: string) => response.headers.getSetCookie().find(header => header.startsWith(name + '=')) ?? ''

async function signIn(app: ReturnType<typeof fixture>) {
  const start = await app.call('/api/google/start')
  const authorize = new URL(start.headers.get('Location')!)
  const state = authorize.searchParams.get('state')!
  const transaction = cookiePair(start, oauthCookie)
  const callback = await app.call('/api/google/callback?code=test-code&state=' + state, {
    headers: { Cookie: transaction.split(';')[0] },
  })
  return { authorize, transaction, callback }
}

afterEach(() => { vi.unstubAllGlobals(); vi.useRealTimers() })

it('exchanges the code with PKCE and reopens the browser session without disclosing its refresh token', async () => {
  const google = vi.fn(async () => new Response(JSON.stringify({
    access_token: 'first-access', refresh_token: 'server-refresh', expires_in: 3600, scope: SCOPE,
  })))
  vi.stubGlobal('fetch', google)
  const app = fixture()
  const { authorize, transaction, callback } = await signIn(app)

  expect(authorize.origin).toBe('https://accounts.google.com')
  expect(authorize.searchParams.get('access_type')).toBe('offline')
  expect(authorize.searchParams.get('scope')).toBe(SCOPE)
  expect(authorize.searchParams.get('code_challenge_method')).toBe('S256')
  expect(authorize.searchParams.get('redirect_uri')).toBe(origin + '/api/google/callback')
  const verifier = transaction.split(';')[0].split('.')[1]
  const challenge = Buffer.from(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(verifier))).toString('base64url')
  expect(authorize.searchParams.get('code_challenge')).toBe(challenge)
  expect(google.mock.calls[0]).toBeDefined()
  const requestOptions = vi.mocked(fetch).mock.calls[0][1]
  expect((requestOptions?.body as URLSearchParams).get('code_verifier')).toBe(verifier)
  expect(callback.headers.get('Location')).toBe('/?google=connected')
  const persisted = cookiePair(callback, sessionCookie)
  expect(persisted).toContain('Secure; HttpOnly; SameSite=Lax')
  expect(persisted).toMatch(/Max-Age=7776000/)
  expect(persisted).not.toContain('first-access')
  expect(persisted).not.toContain('server-refresh')
  expect(await callback.text()).toBe('')

  const cookie = persisted.split(';')[0]
  const reopen = await app.post('/api/google/token', cookie)
  expect(await reopen.json()).toMatchObject({ token: 'first-access' })
  expect(reopen.headers.get('Cache-Control')).toBe('no-store')
  expect(google).toHaveBeenCalledTimes(1)
})

it('rotates refresh credentials and deletes the durable session at disconnect', async () => {
  const google = vi.fn()
    .mockResolvedValueOnce(Response.json({ access_token: 'initial', refresh_token: 'original', expires_in: 3600 }))
    .mockResolvedValueOnce(Response.json({ access_token: 'second', refresh_token: 'rotated', expires_in: 3600 }))
    .mockResolvedValueOnce(Response.json({ access_token: 'third', expires_in: 3600 }))
  vi.stubGlobal('fetch', google)
  const app = fixture()
  const { callback } = await signIn(app)
  const cookie = cookiePair(callback, sessionCookie).split(';')[0]
  const renewed = await app.post('/api/google/token?renew=1', cookie)
  expect(await renewed.json()).toMatchObject({ token: 'second' })
  await app.post('/api/google/token?renew=1', cookie)
  expect(google.mock.calls[2][1].body.get('refresh_token')).toBe('rotated')
  expect((await app.post('/api/google/disconnect', cookie)).headers.get('Set-Cookie')).toContain('Max-Age=0')
  expect((await app.post('/api/google/token', cookie)).status).toBe(401)
  expect([...app.objects.values()][0].storage.size).toBe(0)
})

it('requires state and a same-origin request and drops revoked credentials', async () => {
  const google = vi.fn()
    .mockResolvedValueOnce(Response.json({ access_token: 'initial', refresh_token: 'refresh', expires_in: 3600 }))
    .mockResolvedValueOnce(Response.json({ error: 'invalid_grant' }, { status: 400 }))
  vi.stubGlobal('fetch', google)
  const app = fixture()
  expect((await app.call('/api/google/callback?code=evil&state=wrong')).headers.get('Location')).toBe('/?google=expired')
  expect(google).not.toHaveBeenCalled()
  const { callback } = await signIn(app)
  const cookie = cookiePair(callback, sessionCookie).split(';')[0]
  const crossSite = await app.call('/api/google/disconnect', {
    method: 'POST', headers: { Origin: 'https://other.example', Cookie: cookie },
  })
  expect(crossSite.status).toBe(403)
  const revoked = await app.post('/api/google/token?renew=1', cookie)
  expect(revoked.status).toBe(401)
  expect(revoked.headers.get('Set-Cookie')).toContain('Max-Age=0')
  expect((await app.post('/api/google/token', cookie)).status).toBe(401)
})
