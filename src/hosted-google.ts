import { type Session } from './google'

export const hostedGoogle = import.meta.env.MODE === 'persistent'
export const googleStartUrl = '/api/google/start'

async function call(path: string) {
  try {
    return await fetch('/api/google/' + path, {
      method: 'POST', mode: 'same-origin', credentials: 'same-origin', cache: 'no-store',
      signal: AbortSignal.timeout(15000),
    })
  } catch {
    throw new Error('Could not reach Google sign-in. Check the connection and try syncing again.')
  }
}

export async function hostedGoogleSession(renew = false): Promise<Session | undefined> {
  const response = await call(renew ? 'token?renew=1' : 'token')
  if (response.status === 401) return undefined
  if (!response.ok) throw new Error('Google could not restore the connection. Try syncing again.')
  const data = await response.json() as { token?: string; expiresIn?: number }
  if (!data.token || typeof data.expiresIn !== 'number' || !Number.isFinite(data.expiresIn) || data.expiresIn <= 5) {
    throw new Error('The sign-in service returned an incomplete session.')
  }
  return { token: data.token, expires: Date.now() + data.expiresIn * 1000 }
}

export async function disconnectHostedGoogle() {
  const response = await call('disconnect')
  if (!response.ok) throw new Error('Could not disconnect from Google. Try again.')
}

export function readHostedGoogleResult() {
  const url = new URL(location.href)
  const result = url.searchParams.get('google')
  if (!result) return undefined
  url.searchParams.delete('google')
  history.replaceState(history.state, '', url)
  if (result === 'connected') return undefined
  if (result === 'cancelled') return 'Google sign-in was cancelled. Select Connect Google to try again.'
  if (result === 'expired') return 'Google sign-in expired. Select Connect Google to start again.'
  if (result === 'renewal_unavailable') return 'Google did not grant continuing access. Select Connect Google and approve access to the tracker.'
  return 'Google sign-in could not finish. Try again after checking the Google OAuth configuration.'
}
