import { useEffect, useRef, useState } from 'react'

type SpeechResult = { isFinal: boolean; 0: { transcript: string } }
type SpeechEvent = { results: ArrayLike<SpeechResult> }
type SpeechPhrase = { phrase: string; boost: number }
type SpeechUpdate = (finalText: string, interimText: string) => void
type Recognition = {
  continuous: boolean
  interimResults: boolean
  lang: string
  processLocally?: boolean
  phrases?: SpeechPhrase[]
  onstart: (() => void) | null
  onresult: ((event: SpeechEvent) => void) | null
  onerror: ((event: { error: string }) => void) | null
  onend: (() => void) | null
  start(): void
  stop(): void
  abort(): void
}
type RecognitionConstructor = {
  new (): Recognition
  available?(options: { langs: string[]; processLocally: boolean }): Promise<string>
}
type Capture = {
  field: string
  update: SpeechUpdate
  vocabulary: readonly string[]
  useLocal: boolean
  recognition?: Recognition
  interim: string
  failures: number
  stopping: boolean
  stopTimer?: number
  restartTimer?: number
}

function recognitionConstructor() {
  const browser = window as Window & {
    SpeechRecognition?: RecognitionConstructor
    webkitSpeechRecognition?: RecognitionConstructor
  }
  return browser.SpeechRecognition ?? browser.webkitSpeechRecognition
}

function releaseRecognition(capture: Capture) {
  const recognition = capture.recognition
  if (!recognition) return
  capture.recognition = undefined
  recognition.onstart = recognition.onresult = recognition.onerror = recognition.onend = null
  try { recognition.abort() } catch { /* The browser may have already closed the microphone. */ }
}

export function useDictation() {
  const running = useRef<Capture | undefined>(undefined)
  const localAvailable = useRef(false)
  const hintsUnsupported = useRef({ local: false, browser: false })
  const [state, setState] = useState<{ field: string; phase: 'starting' | 'listening' | 'reconnecting' | 'stopping' }>()
  const [message, setMessage] = useState<{ field: string; text: string }>()
  const available = Boolean(recognitionConstructor())

  useEffect(() => {
    let mounted = true
    async function checkLocalRecognition() {
      const recognition = recognitionConstructor()
      const status = await recognition?.available?.({ langs: [navigator.language || 'en-US'], processLocally: true })
      if (mounted) localAvailable.current = status === 'available'
    }
    void checkLocalRecognition().catch(() => { /* The regular browser engine remains available. */ })
    return () => {
      mounted = false
      const capture = running.current
      if (!capture) return
      running.current = undefined
      window.clearTimeout(capture.restartTimer)
      window.clearTimeout(capture.stopTimer)
      releaseRecognition(capture)
    }
  }, [])

  function preserveInterim(capture: Capture) {
    if (!capture.interim) return
    const text = capture.interim
    capture.interim = ''
    capture.update(text, '')
  }

  function finish(capture: Capture, reason: string) {
    if (running.current !== capture) return
    running.current = undefined
    window.clearTimeout(capture.restartTimer)
    window.clearTimeout(capture.stopTimer)
    releaseRecognition(capture)
    preserveInterim(capture)
    setState(undefined)
    setMessage({ field: capture.field, text: reason })
  }

  function stop() {
    const capture = running.current
    if (!capture || capture.stopping) return
    capture.stopping = true
    const recognition = capture.recognition
    if (!recognition) {
      finish(capture, 'Dictation stopped.')
      return
    }
    setState({ field: capture.field, phase: 'stopping' })
    capture.stopTimer = window.setTimeout(() => finish(capture, 'Dictation stopped.'), 2500)
    try { recognition.stop() } catch { finish(capture, 'Dictation stopped.') }
  }

  function reconnect(capture: Capture, delay: number) {
    releaseRecognition(capture)
    preserveInterim(capture)
    setState({ field: capture.field, phase: 'reconnecting' })
    capture.restartTimer = window.setTimeout(() => connect(capture), delay)
  }

  function connect(capture: Capture) {
    if (running.current !== capture || capture.stopping) return
    const SpeechRecognition = recognitionConstructor()
    if (!SpeechRecognition) {
      finish(capture, 'Speech recognition is unavailable in this browser.')
      return
    }

    let recognition: Recognition
    try { recognition = new SpeechRecognition() }
    catch { finish(capture, 'The microphone could not start. Try keyboard dictation.'); return }
    capture.recognition = recognition
    let finalized = 0
    const started = performance.now()
    const isCurrent = () => running.current === capture && capture.recognition === recognition
    recognition.continuous = true
    recognition.interimResults = true
    recognition.lang = navigator.language || 'en-US'
    const mode = capture.useLocal && 'processLocally' in recognition ? 'local' : 'browser'
    if (mode === 'local') recognition.processLocally = true

    const Phrase = (window as Window & { SpeechRecognitionPhrase?: new (phrase: string, boost: number) => SpeechPhrase }).SpeechRecognitionPhrase
    let usingHints = false
    if (!hintsUnsupported.current[mode] && Phrase && capture.vocabulary.length && 'phrases' in recognition) {
      try {
        recognition.phrases = capture.vocabulary.map(phrase => new Phrase(phrase, 3))
        usingHints = true
      } catch { hintsUnsupported.current[mode] = true }
    }
    function retry(error?: string) {
      if (!isCurrent()) return
      if (capture.stopping) {
        finish(capture, 'Dictation stopped.')
        return
      }
      if (usingHints && (error === 'phrases-not-supported' || error === 'aborted' || error === 'startup')) {
        hintsUnsupported.current[mode] = true
      }
      const established = performance.now() - started > 2000 || finalized > 0
      if (established) capture.failures = 0
      // Hand off immediately when a healthy session ends. Back off on repeated failures.
      const endedNormally = !error || error === 'no-speech'
      const delay = endedNormally && established ? 0 : Math.min(4000, 150 * 2 ** capture.failures)
      capture.failures += 1
      reconnect(capture, delay)
    }
    function fallBackToBrowser() {
      capture.useLocal = false
      localAvailable.current = false
      reconnect(capture, 0)
    }

    recognition.onstart = () => {
      if (isCurrent() && !capture.stopping) setState({ field: capture.field, phase: 'listening' })
    }
    recognition.onresult = event => {
      if (!isCurrent()) return
      const final: string[] = []
      const interim: string[] = []
      // Final results precede interim results and never change within one recognition session.
      for (let i = finalized; i < event.results.length; i++) {
        const result = event.results[i]
        if (!result.isFinal) interim.push(result[0].transcript)
        else {
          finalized = i + 1
          final.push(result[0].transcript)
        }
      }
      const text = final.join(' ').trim()
      const preview = interim.join(' ').trim()
      if (!text && (!preview || preview === capture.interim)) return
      capture.failures = 0
      capture.interim = preview
      capture.update(text, preview)
    }
    recognition.onerror = ({ error }) => {
      if (!isCurrent()) return
      if (mode === 'local' && !capture.stopping && (error === 'language-not-supported' || error === 'service-not-allowed' || error === 'network')) {
        fallBackToBrowser()
        return
      }
      if (error === 'no-speech' || error === 'aborted' || error === 'network' || (usingHints && error === 'phrases-not-supported')) {
        retry(error)
        return
      }
      const reason = error === 'not-allowed' || error === 'service-not-allowed'
        ? 'Microphone access is unavailable. Allow microphone access for this site in your browser settings.'
        : error === 'audio-capture'
          ? 'No microphone was detected. Check that your microphone is connected and available to this browser.'
          : 'Speech recognition is unavailable. Try the microphone again or use your keyboard’s dictation.'
      finish(capture, capture.stopping ? 'Dictation stopped.' : reason)
    }
    recognition.onend = () => retry()
    try { recognition.start() }
    catch (error) {
      if (usingHints || error instanceof DOMException && error.name === 'InvalidStateError') retry('startup')
      else if (mode === 'local') fallBackToBrowser()
      else finish(capture, 'The microphone could not start. Try again or use keyboard dictation.')
    }
  }

  function start(field: string, update: SpeechUpdate, vocabulary: readonly string[]) {
    if (running.current) return
    const capture: Capture = { field, update, vocabulary, useLocal: localAvailable.current, interim: '', failures: 0, stopping: false }
    running.current = capture
    setMessage(undefined)
    setState({ field, phase: 'starting' })
    connect(capture)
  }

  return { available, state, message, start, stop }
}
