import { isFreshSession, type Session } from './google'
import type { SessionMessage } from './google-session'

let session: Session | undefined

globalThis.addEventListener('connect', event => {
  const port = (event as MessageEvent).ports[0]
  port.onmessage = (message: MessageEvent<SessionMessage>) => {
    const reply = message.ports[0]
    if (!reply) return
    const data = message.data
    switch (data.type) {
      case 'remember':
        session = isFreshSession(data.session) ? data.session : undefined
        reply.postMessage(session ? true : undefined)
        break
      case 'restore':
        if (!isFreshSession(session)) session = undefined
        reply.postMessage(session)
        break
      case 'forget':
        if (!data.session || (session?.token === data.session.token && session.expires === data.session.expires)) {
          session = undefined
        }
        reply.postMessage(true)
        break
    }
    reply.close()
  }
})
