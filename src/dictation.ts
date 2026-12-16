import { useEffect, useRef, useState } from 'react'

type SpeechResult = { isFinal: boolean; 0: { transcript: string } }
type SpeechEvent = { resultIndex: number; results: ArrayLike<SpeechResult> }
type SpeechPhrase = { phrase: string; boost: number }
type Recognition = {
  continuous: boolean
  interimResults: boolean
  lang: string
  phrases?: SpeechPhrase[]
  onstart: (() => void) | null
  onresult: ((event: SpeechEvent) => void) | null
  onerror: ((event: { error: string }) => void) | null
  onend: (() => void) | null
  start(): void
  stop(): void
  abort(): void
}
type RecognitionConstructor = new () => Recognition
type Capture = {
  recognition: Recognition
  field: string
  finalized: Set<number>
  stopping: boolean
  stopTimer?: number
  biased?: boolean
}

function recognitionConstructor() {
  const browser = window as Window & {
    SpeechRecognition?: RecognitionConstructor
    webkitSpeechRecognition?: RecognitionConstructor
  }
  return browser.SpeechRecognition ?? browser.webkitSpeechRecognition
}

function clearCapture(capture: Capture) {
  window.clearTimeout(capture.stopTimer)
  const recognition = capture.recognition
  recognition.onstart = recognition.onresult = recognition.onerror = recognition.onend = null
  try { recognition.abort() } catch { /* The browser may have already closed the microphone. */ }
}

export function useDictation() {
  const running = useRef<Capture | undefined>(undefined)
  const [state, setState] = useState<{ field: string; phase: 'starting' | 'listening' | 'stopping'; interim: string }>()
  const [message, setMessage] = useState<{ field: string; text: string }>()
  const available = Boolean(recognitionConstructor())

  useEffect(() => {
    function closeInBackground() {
      if (document.visibilityState === 'hidden') stop()
    }
    document.addEventListener('visibilitychange', closeInBackground)
    return () => {
      document.removeEventListener('visibilitychange', closeInBackground)
      if (running.current) clearCapture(running.current)
      running.current = undefined
    }
  }, [])

  function finish(capture: Capture, reason: string) {
    if (running.current !== capture) return
    running.current = undefined
    clearCapture(capture)
    setState(undefined)
    setMessage({ field: capture.field, text: reason })
  }

  function stop() {
    const capture = running.current
    if (!capture || capture.stopping) return
    capture.stopping = true
    setState(current => current ? { ...current, phase: 'stopping' } : undefined)
    capture.stopTimer = window.setTimeout(() => finish(capture, 'Dictation stopped.'), 2500)
    try { capture.recognition.stop() } catch { finish(capture, 'Dictation stopped.') }
  }

  function start(field: string, append: (text: string) => void, vocabulary: readonly string[]) {
    if (running.current) return
    const SpeechRecognition = recognitionConstructor()
    if (!SpeechRecognition) return
    let recognition: Recognition
    try { recognition = new SpeechRecognition() }
    catch { setMessage({ field, text: 'The microphone could not start. Try keyboard dictation.' }); return }
    const capture: Capture = { recognition, field, finalized: new Set(), stopping: false }
    recognition.continuous = true
    recognition.interimResults = true
    recognition.lang = navigator.language || 'en-US'
    const Phrase = (window as Window & { SpeechRecognitionPhrase?: new (phrase: string, boost: number) => SpeechPhrase }).SpeechRecognitionPhrase
    if (Phrase && vocabulary.length && 'phrases' in recognition) {
      try {
        recognition.phrases = vocabulary.map(word => new Phrase(word, 4))
        capture.biased = true
      } catch { /* Some speech engines do not support contextual biasing. */ }
    }
    running.current = capture
    setMessage(undefined)
    setState({ field, phase: 'starting', interim: '' })

    recognition.onstart = () => {
      if (running.current === capture && !capture.stopping) setState({ field, phase: 'listening', interim: '' })
    }
    recognition.onresult = event => {
      if (running.current !== capture) return
      const final: string[] = []
      const interim: string[] = []
      for (let i = event.resultIndex; i < event.results.length; i++) {
        const result = event.results[i]
        if (!result.isFinal) interim.push(result[0].transcript)
        else if (!capture.finalized.has(i)) {
          capture.finalized.add(i)
          final.push(result[0].transcript)
        }
      }
      const text = final.join(' ').trim()
      if (text) append(text)
      setState(current => current ? { ...current, interim: interim.join(' ').trim() } : undefined)
    }
    recognition.onerror = ({ error }) => {
      if (running.current === capture && error === 'phrases-not-supported' && capture.biased && !capture.stopping) {
        capture.biased = false
        recognition.onend = () => {
          if (running.current !== capture) return
          if (capture.stopping) { finish(capture, 'Dictation stopped.'); return }
          clearCapture(capture)
          running.current = undefined
          start(field, append, [])
        }
        return
      }
      const reason = error === 'not-allowed' || error === 'service-not-allowed'
        ? 'Microphone access is unavailable. Allow microphone access for this site in your browser settings.'
        : error === 'audio-capture'
          ? 'No microphone was detected. Check that your microphone is connected and available to this browser.'
          : error === 'network'
            ? 'Speech recognition could not reach the browser’s speech service. Check your connection and try again, or use your keyboard’s dictation.'
            : error === 'no-speech'
              ? 'No speech was detected. Tap the microphone to try again.'
              : 'Dictation stopped unexpectedly. Tap the microphone to try again.'
      finish(capture, capture.stopping ? 'Dictation stopped.' : reason)
    }
    recognition.onend = () => {
      if (running.current !== capture) return
      if (!capture.stopping && capture.finalized.size > 0 && document.visibilityState === 'visible') {
        capture.finalized.clear()
        setState({ field, phase: 'listening', interim: '' })
        try { recognition.start(); return } catch { /* Some browsers need a fresh tap to continue. */ }
      }
      finish(capture, capture.stopping ? 'Dictation stopped.' : 'Dictation ended. Tap the microphone to continue.')
    }
    try { recognition.start() }
    catch { finish(capture, 'The microphone could not start. Try again or use keyboard dictation.') }
  }

  return { available, state, message, start, stop }
}
