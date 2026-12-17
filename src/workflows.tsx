import { useEffect, useRef, useState } from 'react'
import type { ChangeEvent, KeyboardEvent, SetStateAction } from 'react'
import { flushSync } from 'react-dom'
import { ArrowRight, Calendar, CalendarRange, Check, ChevronDown, ChevronLeft, Clipboard, ClipboardList, CodeXml, Download, ExternalLink, FastForward, Files, FileText, FileUp, Info, ListChecks, Maximize2, MessageSquare, Mic, Minimize2, Pencil, Play, PlusCircle, RotateCw, Save, Search, Square, SquareCheck, Target, X } from 'lucide-react'
import { combinedCatalog, searchCatalog } from './catalog'
import {
  type Completion, type Draft, type Problem, type RecallHighlight, type Registration, type Revision, type RevisionStage, type SavedReview, type SavedTimer, type Tracker,
  activeRevisions, addDays, aggregate, CHECKPOINTS, CHECKPOINT_RECALL_LIMIT, CODING_RESULTS, type CodingResult, dateLabel, dateRange, dateValid, daysOf, emptyRecallNotes, FOLLOW_UPS, hasRecallNotes, isSlow, RECALL_NOTE_LIMIT,
  mockCandidate, pending, RECALL_HIGHLIGHT_LIMIT, recallPoint, recommendations, REVISION_STAGES, score, timerElapsed, timerMinutes, timerStageTimes, todayAt, tracked, validatePlan, weakest,
} from './model'
import { CompletionStatus, DataTable, DifficultyLabel, Empty, format, Notice, ProblemName, Section } from './ui'
import { useDictation } from './dictation'
import { addRecallHighlight, moveRecallHighlights, HighlightedRecall, RecallHighlighter } from './recall-highlights'

export function freshDraft(date = todayAt()): Draft {
  return { predicted: null, checks: Array<boolean>(8).fill(false), followups: Array<boolean>(5).fill(false), minutes: null, notes: '', actualDate: date, peeked: false }
}

function PartialRecallIcon() {
  return <svg className="partial-icon" width="18" height="18" viewBox="0 0 20 20" aria-hidden="true">
    <path d="M10 2.5a7.5 7.5 0 0 0 0 15Z" fill="currentColor" />
    <circle cx="10" cy="10" r="7.5" fill="none" stroke="currentColor" strokeWidth="1.8" />
  </svg>
}

const revisionIconPaths = {
  stopwatch: 'M12 5V2.5M9 2.5h6m3 4 2-2m-8 9v-4',
  prediction: 'M2.5 15h4v7h-4zm7-6h4v13h-4zm7-6h4v19h-4z',
  pause: 'M8 5v14m8-14v14',
  target: 'M20.4 9a9 9 0 1 1-5.4-5.4m2.6 7.2a6 6 0 1 1-4.4-4.4M12 12l8.5-8.5m-1.2-.3 2.6-1-1 2.6',
}

function RevisionIcon({ name, size }: { name: keyof typeof revisionIconPaths; size: number }) {
  return <svg className="revision-outline-icon" aria-hidden="true" width={size} height={size} viewBox="0 0 24 24" fill="none"
    stroke="currentColor" strokeWidth="1.65" strokeLinecap="round" strokeLinejoin="round">
    {name === 'stopwatch' && <circle cx="12" cy="13.5" r="8.5" />}
    <path d={revisionIconPaths[name]} />
  </svg>
}

type NoteSelection = { start: number; end: number }
type NoteUpdate = (transform: (value: string) => string) => void
type DictationTarget = { field: string; label: string }
const checkpointTarget: DictationTarget = { field: 'checkpoint-recall', label: 'Checkpoint recall note' }
type InterimSpan = NoteSelection & { caret: number }
type LiveNote = { editor: HTMLTextAreaElement; interim?: InterimSpan; editedInterim: boolean }
type NoteBuffer = { value: string; selection: NoteSelection; maxLength: number; scrollToEnd: boolean }

function writeSpeech(buffer: NoteBuffer, text: string, interim?: InterimSpan): InterimSpan | undefined {
  const { value, selection: { start: selectionStart, end: selectionEnd }, maxLength } = buffer
  const { start, end } = interim ?? { start: selectionStart, end: selectionEnd }
  const before = value.slice(0, start)
  const after = value.slice(end)
  const prefix = before && !/[\s([{]$/.test(before) && !/^[.,;:!?)]/.test(text) ? ' ' : ''
  const suffix = after && !/^[\s.,;:!?)]/.test(after) ? ' ' : ''
  const room = maxLength - before.length - after.length - prefix.length - suffix.length
  const spoken = text.slice(0, Math.max(0, room)).trimEnd()
  if (!spoken) return interim

  const insertion = prefix + spoken + suffix
  const caret = start + prefix.length + spoken.length
  const followSpeech = !interim || selectionStart === interim.caret && selectionEnd === interim.caret
  const nextValue = before + insertion + after
  const shiftSelection = (offset: number) => offset <= start ? offset : offset >= end ? offset + nextValue.length - value.length : caret
  buffer.value = nextValue
  buffer.selection = { start: followSpeech ? caret : shiftSelection(selectionStart), end: followSpeech ? caret : shiftSelection(selectionEnd) }
  buffer.scrollToEnd = followSpeech && caret === nextValue.length
  return { start, end: start + insertion.length, caret }
}

const codingVocabulary = ['brute force', 'time complexity', 'space complexity', 'Big O', 'O(n log n)', 'O(n squared)',
  'monotonic stack', 'hash map', 'binary search', 'two pointers', 'sliding window', 'edge cases']

function duration(ms: number) {
  const seconds = Math.floor(ms / 1000)
  const hours = Math.floor(seconds / 3600)
  const minutes = Math.floor(seconds / 60) % 60
  return [...(hours ? [hours] : []), minutes, seconds % 60].map(unit => String(unit).padStart(2, '0')).join(':')
}

export function Recall({
  revision, completion, review, draft, change, save, saveProgress, saveReview, marksChanged, timer, changeTimer, busy, canSave, index, total, back,
}: {
  revision: Revision; completion?: Completion; review?: SavedReview; draft: Draft; change: (draft: SetStateAction<Draft>) => void
  save: (next: boolean) => Promise<boolean>; saveProgress: () => void; saveReview: () => void; marksChanged: boolean; timer?: SavedTimer
  changeTimer: (action: 'toggle' | 'stop' | 'reset' | RevisionStage) => void; busy: boolean; canSave: boolean; index: number; total: number; back: () => void
}) {
  const value = draft
  const [clock, setClock] = useState(Date.now)
  const activeTimer = timer !== undefined && timer.startedAt !== null
  useEffect(() => {
    if (!activeTimer) return
    const interval = window.setInterval(() => setClock(Date.now()), 500)
    return () => window.clearInterval(interval)
  }, [activeTimer])
  const hasTimed = activeTimer || Boolean(timer?.elapsedMs || timer?.stage)
  const timing = completion?.revisionTiming
  const elapsedMs = timing?.elapsedMs ?? (timer ? timerElapsed(timer, clock) : 0)
  const stages = timing?.stages ?? timerStageTimes(timer, clock)
  const stageKeys = Object.keys(REVISION_STAGES) as RevisionStage[]
  const stageIcons = { recall: SquareCheck, coding: CodeXml, followups: MessageSquare }
  const problemSolving = stages.recall + stages.coding
  const unassigned = elapsedMs - problemSolving - stages.followups
  const locked = busy
  const notes = value.recallNotes ?? emptyRecallNotes()
  const checkpointLabels = CHECKPOINTS.map((label, i) => 'C' + (i + 1) + '. ' + label)
  const checkpointRecall = notes.checkpointRecall ?? notes.checkpoints.flatMap((note, i) =>
    note.trim() ? [checkpointLabels[i] + ': ' + note] : []).join('\n\n')
  const highlights = notes.checkpointHighlights ?? []
  const [reviewingHighlights, setReviewHighlightMode] = useState(false)
  const [showRevisionInfo, setShowRevisionInfo] = useState(false)
  const recallPreview = useRef<HTMLDivElement>(null)
  const reviewNotes = draft.review?.notes ?? review?.notes ?? emptyRecallNotes()
  const voice = useDictation()
  const [dictationTarget, setDictationTarget] = useState(checkpointTarget)
  const [recordingTarget, setRecordingTarget] = useState(checkpointTarget)
  const noteUpdates = new Map<string, NoteUpdate>([[checkpointTarget.field, updateCheckpointRecall]])
  const displayedTarget = voice.state ? recordingTarget : dictationTarget
  const selections = useRef<Record<string, NoteSelection>>({})
  const dictationEditor = useRef<LiveNote>(undefined)
  const [expanded, setExpanded] = useState<Record<string, boolean>>({})
  const noteDrag = useRef<{ pointer: number; startY: number; height: number; direction: number; note: HTMLTextAreaElement }>(undefined)
  const writingDisabled = busy || !canSave || Boolean(voice.state)
  function saveHighlights(checkpointHighlights: RecallHighlight[]) {
    change(current => ({ ...current, recallNotes: {
      ...(current.recallNotes ?? emptyRecallNotes()), checkpointRecall, checkpointHighlights,
    } }))
  }
  function reviewHighlights() {
    const selection = selections.current['checkpoint-recall']
    if (selection && selection.start < selection.end && selection.end <= checkpointRecall.length) {
      const next = addRecallHighlight(highlights, [selection.start, selection.end])
      if (next.length <= RECALL_HIGHLIGHT_LIMIT) saveHighlights(next)
    }
    setReviewHighlightMode(true)
  }
  function updateCheckpointRecall(update: (value: string) => string) {
    change(current => {
      const currentNotes = current.recallNotes ?? emptyRecallNotes()
      const before = currentNotes.checkpointRecall ?? checkpointRecall
      const after = update(before)
      return { ...current, recallNotes: {
        ...currentNotes, checkpointRecall: after,
        checkpointHighlights: moveRecallHighlights(before, after, currentNotes.checkpointHighlights),
      } }
    })
  }
  function resizeControl(field: string, label: string) {
    return <button type="button" className="dictation-button"
      aria-label={(expanded[field] ? 'Shrink ' : 'Expand ') + label} aria-expanded={Boolean(expanded[field])}
      onClick={event => {
        const note = event.currentTarget.closest('.recall-note-entry')?.querySelector<HTMLElement>('textarea, .point-note-saved')
        note?.style.removeProperty('height')
        setExpanded(current => ({ ...current, [field]: !current[field] }))
      }}>
      {expanded[field] ? <Minimize2 size={16} /> : <Maximize2 size={16} />}
      {field === 'checkpoint-recall' && (expanded[field] ? 'Shrink' : 'Expand')}
    </button>
  }
  const focusReview = useRef(false)
  const firstReviewNote = useRef<HTMLTextAreaElement>(null)
  useEffect(() => {
    if (!completion || busy || !focusReview.current) return
    focusReview.current = false
    firstReviewNote.current?.focus()
  }, [completion, busy])
  const [copyStatus, setCopyStatus] = useState<{ id: string; message: string }>()
  async function copyRecall() {
    const lines = (kind: 'checks' | 'followups', labels: readonly string[], values: string[]) =>
      labels.map((label, i) => {
        let result = ''
        if (completion) {
          result = completion.partial?.includes(recallPoint(kind, i))
            ? ' [◐ Partially right]' : completion[kind][i] ? ' [✓ Correct]' : ' [✗ Missed]'
        }
        const note = review?.notes[kind === 'checks' ? 'checkpoints' : 'followups'][i]
        const correction = note?.trim() ? '\nReview note: ' + note.trim() : ''
        return label + (kind === 'followups' ? ': ' + (values[i].trim() || '(blank)') : '') + result + correction
      }).join('\n')
    try {
      await navigator.clipboard.writeText([
        '#' + revision.number + ' ' + revision.name,
        ...(checkpointRecall.trim() ? ['Recall note:\n' + checkpointRecall.trim()] : []),
        lines('checks', checkpointLabels, notes.checkpoints),
        lines('followups', FOLLOW_UPS, notes.followups),
        ...(completion?.codingResult ? ['Coding result: ' + CODING_RESULTS[completion.codingResult]] : []),
        ...(timing ? ['Revision timing: ' + stageKeys.map(stage => REVISION_STAGES[stage] + ' ' + duration(stages[stage])).join(' · ') +
          ' · Problem solving ' + duration(problemSolving) + ' · Total elapsed ' + duration(elapsedMs)] : []),
        ...(completion?.notes.trim() ? ['Revision notes: ' + completion.notes] : []),
      ].join('\n\n'))
      setCopyStatus({ id: revision.id, message: completion ? 'Assessment report copied.' : 'Recall notes copied.' })
    } catch {
      setCopyStatus({ id: revision.id, message: 'Clipboard unavailable. You can select and copy your notes.' })
    }
  }
  function toggleDictation() {
    if (voice.state) { voice.stop(); return }
    const { field } = dictationTarget
    const update = noteUpdates.get(field)
    if (!update) return
    if (field === checkpointTarget.field && reviewingHighlights) flushSync(() => setReviewHighlightMode(false))
    const editor = document.getElementById(field)
    if (!(editor instanceof HTMLTextAreaElement) || editor.readOnly) return

    const selection = selections.current[field] ?? { start: editor.value.length, end: editor.value.length }
    editor.focus({ preventScroll: true })
    editor.setSelectionRange(selection.start, selection.end)
    const live: LiveNote = { editor, editedInterim: false }
    dictationEditor.current = live
    setRecordingTarget(dictationTarget)
    voice.start(field, (finalText, interimText) => {
      if (dictationEditor.current !== live) return
      const buffer: NoteBuffer = {
        value: editor.value, maxLength: editor.maxLength, scrollToEnd: false,
        selection: { start: editor.selectionStart, end: editor.selectionEnd },
      }
      if (finalText) {
        if (!live.editedInterim) writeSpeech(buffer, finalText, live.interim)
        live.interim = undefined
        live.editedInterim = false
      }
      if (interimText && !live.editedInterim) live.interim = writeSpeech(buffer, interimText, live.interim)
      // Apply the confirmed words and live preview together before moving the caret.
      const { value, selection } = buffer
      if (value !== editor.value) flushSync(() => update(() => value))
      if (editor.selectionStart !== selection.start || editor.selectionEnd !== selection.end) {
        editor.setSelectionRange(selection.start, selection.end)
      }
      if (buffer.scrollToEnd) editor.scrollTop = editor.scrollHeight
      selections.current[field] = selection
    }, [revision.name, ...codingVocabulary])
  }

  function noteEditor(field: string, label: string, note: string, disabled: boolean, update: NoteUpdate,
    { maxLength = RECALL_NOTE_LIMIT, rows = 2 }: { maxLength?: number; rows?: number } = {}) {
    const microphone = voice.state?.field === field ? voice.state : undefined
    noteUpdates.set(field, update)
    return <>
      <div className={'recall-note-entry' + (field === 'checkpoint-recall' ? ' checkpoint-recall-entry' : '') + (expanded[field] ? ' note-expanded' : '')}>
        {field === 'checkpoint-recall' && <label className="note-label" htmlFor={field}>Recall note</label>}
        <div className="resizable-note">
          {field === 'checkpoint-recall' && highlights.length > 0 && <div className="recall-preview" ref={recallPreview} aria-hidden="true">
            <HighlightedRecall text={note} ranges={highlights} />
          </div>}
          <textarea id={field} ref={field === 'review-C1' ? firstReviewNote : undefined} rows={expanded[field] ? rows + 6 : rows}
            aria-label={label} placeholder={field === 'checkpoint-recall' ? 'Explain your full approach, from brute force to edge cases.' : field === 'general' ? 'Additional observations' : field.startsWith('review') ? 'Correction or missed point' : 'Recall note'}
            maxLength={maxLength} readOnly={disabled} value={note}
            onFocus={() => {
              if (dictationTarget.field !== field) setDictationTarget({ field, label })
            }}
            onScroll={event => {
              if (field === 'checkpoint-recall' && recallPreview.current) recallPreview.current.scrollTop = event.currentTarget.scrollTop
            }}
            onBlur={event => {
              if (field !== 'checkpoint-recall' && !expanded[field] && !microphone) event.currentTarget.scrollTop = 0
            }}
            onSelect={event => {
              const { selectionStart: start, selectionEnd: end } = event.currentTarget
              selections.current[field] = { start, end }
            }}
            onChange={event => {
              const { value: text, selectionStart: start, selectionEnd: end } = event.currentTarget
              const live = dictationEditor.current
              const interim = live?.interim
              if (microphone && live?.editor === event.currentTarget && interim) {
                const speech = note.slice(interim.start, interim.end)
                const shift = text.length - note.length
                if (text.slice(interim.start, interim.end) !== speech) {
                  if (text.slice(interim.start + shift, interim.end + shift) === speech) {
                    live.interim = { start: interim.start + shift, end: interim.end + shift, caret: interim.caret + shift }
                  } else {
                    // Speech may revise provisional words, but an explicit edit takes precedence.
                    live.interim = undefined
                    live.editedInterim = true
                  }
                }
              }
              selections.current[field] = { start, end }
              update(() => text)
            }} />
          {(['bottom', 'top', 'left', 'right'] as const).map(edge => <div key={edge} className={'note-resize-edge edge-' + edge} aria-hidden="true"
            onPointerDown={event => {
              if (event.button !== 0 || !event.isPrimary) return
              const note = event.currentTarget.parentElement?.querySelector('textarea')
              if (!note) return
              event.preventDefault()
              event.currentTarget.setPointerCapture(event.pointerId)
              noteDrag.current = { pointer: event.pointerId, startY: event.clientY, height: note.offsetHeight, direction: edge === 'top' ? -1 : 1, note }
            }}
            onPointerMove={event => {
              const drag = noteDrag.current
              if (drag?.pointer === event.pointerId) drag.note.style.height = `${Math.max(40, drag.height + (event.clientY - drag.startY) * drag.direction)}px`
            }}
            onLostPointerCapture={event => {
              if (noteDrag.current?.pointer === event.pointerId) noteDrag.current = undefined
            }} />)}
        </div>
        <div className="note-tools">
          {field === 'checkpoint-recall' && <button type="button" className="dictation-button" aria-label="Highlight recall note"
            disabled={disabled || Boolean(voice.state) || !note.trim()} onClick={reviewHighlights}>
            <Pencil size={16} aria-hidden="true" /> Highlight
          </button>}
          {resizeControl(field, label)}
        </div>
      </div>
      {microphone && <div className="dictation-status">
        <span role="status">{microphone.phase === 'listening' ? 'Listening…' : microphone.phase === 'starting' ? 'Starting microphone…' : microphone.phase === 'reconnecting' ? 'Reconnecting microphone…' : 'Finishing…'}</span>
        {note.length >= maxLength && <p>This note has reached its character limit.</p>}
      </div>}
      {voice.message?.field === field && <p className="dictation-message" role="status">{voice.message.text}</p>}
    </>
  }

  function assessmentResult(correct: boolean, partial: boolean) {
    return <small className="assessment-result">
      {partial ? <PartialRecallIcon />
        : correct ? <Check size={15} aria-hidden="true" /> : <X size={15} aria-hidden="true" />}
      <span>{partial ? 'Partially right' : correct ? 'Correct' : 'Missed'}</span>
    </small>
  }

  const assessment = (kind: 'checks' | 'followups', labels: readonly string[]) => labels.map((label, i) => {
    const point = recallPoint(kind, i)
    const partial = value.partial?.includes(point) ?? false
    const correct = value[kind][i] && !partial
    const missed = completion ? !value[kind][i] : (draft.markedMisses?.includes(point) ?? false)
    const state = partial ? ' partial' : missed ? ' missed' : correct ? ' correct' : ''
    const noteKind = kind === 'checks' ? 'checkpoints' : 'followups'
    const note = notes[noteKind][i]
    const disabled = busy || value.predicted === null

    function mark(next: 'correct' | 'partial' | 'missed' | 'unmarked') {
      change(current => {
        const otherMisses = (current.markedMisses ?? []).filter(item => item !== point)
        const otherPartial = (current.partial ?? []).filter(item => item !== point)
        return {
          ...current,
          [kind]: current[kind].map((item, index) => index === i ? next === 'correct' || next === 'partial' : item),
          markedMisses: next === 'missed' ? [...otherMisses, point] : otherMisses,
          partial: next === 'partial' ? [...otherPartial, point] : otherPartial,
        }
      })
    }
    function updateNote(update: (previous: string) => string) {
      change(current => {
        const previous = current.recallNotes ?? emptyRecallNotes()
        const updated = previous[noteKind].map((item, index) => index === i ? update(item) : item)
        return { ...current, recallNotes: { ...previous, [noteKind]: updated } }
      })
    }
    function updateReview(update: (previous: string) => string) {
      const attempt = crypto.randomUUID()
      change(current => {
        const previous = current.review?.notes ?? review?.notes ?? emptyRecallNotes()
        return {
          ...current,
          review: {
            baseVersion: current.review?.baseVersion ?? review?.version ?? '',
            attempt: current.review?.attempt ?? attempt,
            notes: { ...previous, [noteKind]: previous[noteKind].map((item, index) => index === i ? update(item) : item) },
          },
        }
      })
    }
    return <div key={point} className={'recall-item' + (kind === 'checks' ? ' checkpoint-item' : '')}>
      <div className="point-notes">
        <div className={'check-option' + state}>
          {kind === 'checks' ? <><span>C{i + 1}</span><span>{CHECKPOINTS[i]}</span></> : 'F' + (i + 1)}
        </div>
        {kind === 'followups' && <div className="point-note">
          <label className="note-label" htmlFor={'recall-' + point}>Recall note</label>
          {noteEditor('recall-' + point, label + ' recall note', note, locked, updateNote, { rows: 1 })}
        </div>}
        <div className="point-note">
          <label className="note-label" htmlFor={'review-' + point}>Review note</label>
          {noteEditor('review-' + point, label + ' review note', reviewNotes[noteKind][i], locked, updateReview, { rows: 1 })}
        </div>
        <fieldset className={'recall-result' + state} aria-label={label + ' recall result'}>
          <legend className="note-label">Recall result</legend>
          {completion && assessmentResult(correct, partial)}
          <div className="result-options">
            <label className="result-choice full">
              <input type="checkbox" aria-label={'Full: ' + label} checked={correct} disabled={disabled}
                onChange={event => mark(event.target.checked ? 'correct' : 'unmarked')} />
              <Check size={16} aria-hidden="true" /> Full
            </label>
            <button type="button" className="result-choice partial" aria-label={'Partial: ' + label}
              aria-pressed={partial} disabled={disabled} onClick={() => mark(partial ? 'unmarked' : 'partial')}>
              <PartialRecallIcon /> Partial
            </button>
            <button type="button" className="result-choice missed" aria-label={'Mark ' + label + ' missed'}
              aria-pressed={missed} disabled={disabled} onClick={() => mark(missed ? 'unmarked' : 'missed')}>
              <X size={16} aria-hidden="true" /> Missed
            </button>
          </div>
        </fieldset>
      </div>
    </div>
  })

  return <>
    <div className={'recall-page-heading' + (voice.available ? ' has-dictation' : '')}>
      <div className="recall-title"><h1>Quick Revision</h1><span aria-hidden="true">/</span>
        <div className="revision-info" onBlur={event => {
          if (event.relatedTarget && !event.currentTarget.contains(event.relatedTarget)) setShowRevisionInfo(false)
        }} onKeyDown={event => {
          if (event.key !== 'Escape' || !showRevisionInfo) return
          setShowRevisionInfo(false)
          event.currentTarget.querySelector('button')?.focus()
        }}>
          <h2><button type="button" title="Revision information and actions" aria-expanded={showRevisionInfo}
            aria-controls={showRevisionInfo ? 'revision-info-panel' : undefined} onClick={() => setShowRevisionInfo(open => !open)}>{revision.name}</button></h2>
          {showRevisionInfo && <div id="revision-info-panel" className="panel revision-info-panel">
            <button className="back-link" type="button" onClick={back}><ChevronLeft size={16} /> Today’s revisions</button>
            <span>#{revision.number}{revision.type === 'Mock' ? ' · Sunday mock' : ''}</span>
            <span>Scheduled {dateLabel(revision.date, { dateStyle: 'medium' })} · {revision.limit} min limit</span>
            {revision.slot !== revision.date && <span>Carried to {dateLabel(revision.slot)}</span>}
            {total > 0 && index >= 0 && <span>Revision {index + 1} of {total}</span>}
            <CompletionStatus revision={revision} completion={completion} />
            {!completion && <div className="form-actions inline">
              <button type="button" className="button secondary compact" aria-pressed={draft.peeked} disabled={busy}
                onClick={() => change({ ...draft, peeked: !draft.peeked })}>{draft.peeked ? 'Undo viewed status' : 'Record answer viewed'}</button>
              <button type="button" className="button secondary compact" form="revision-form" disabled={writingDisabled} onClick={event => {
                if (!event.currentTarget.form?.reportValidity()) return
                setShowRevisionInfo(false)
                focusReview.current = true
                void save(false).then(saved => { if (!saved) focusReview.current = false })
              }}>Complete &amp; review notes</button>
            </div>}
            {draft.peeked && !completion && <p className="helper"><Info size={16} /> Answer viewed. Revisit this problem on another day.</p>}
          </div>}
        </div>
      </div>
      <div className="recall-heading-actions">
        {completion && <CompletionStatus revision={revision} completion={completion} />}
        {voice.available && <div className="recall-dictation">
          <span className="dictation-target-label">{displayedTarget.label.replace(/^Q(?=[1-5] )/, 'F')}</span>
          <button type="button" className="button secondary" aria-label={(voice.state ? 'Stop dictation for ' : 'Dictate ') + displayedTarget.label}
            aria-pressed={Boolean(voice.state)} disabled={voice.state ? voice.state.phase === 'stopping' : locked}
            onMouseDown={event => event.preventDefault()} onClick={toggleDictation}>
            {voice.state ? <Square size={15} aria-hidden="true" /> : <Mic size={17} aria-hidden="true" />}
            {voice.state ? 'Stop' : 'Dictate'}
          </button>
        </div>}
      </div>
    </div>
    <form id="revision-form" onSubmit={event => {
      event.preventDefault()
      if (writingDisabled) return
      if (completion) saveReview()
      else saveProgress()
    }} className="recall-form">
      {(!completion || timing) && <section className="revision-timer" aria-label={completion ? 'Revision timing' : 'Revision timer'}>
        <div className="panel timer-total">
          <RevisionIcon name="stopwatch" size={43} />
          <div><span>Total elapsed</span><strong className="timer-display" role="timer" aria-label="Elapsed time">{duration(elapsedMs)}</strong></div>
        </div>
        <div className="panel timer-splits">
          {stageKeys.map(stage => {
            const Icon = stageIcons[stage]
            const label = <span><Icon size={24} aria-hidden="true" />{REVISION_STAGES[stage]}</span>
            return completion
              ? <div className="timer-split" key={stage}>{label}<strong>{duration(stages[stage])}</strong></div>
              : <button type="button" className="timer-split"
                  aria-pressed={timer?.stage?.active === stage && !timer?.stopped} title={'Switch timing to ' + REVISION_STAGES[stage]}
                  disabled={busy || !canSave || !hasTimed || timer?.stopped} key={stage} onClick={() => changeTimer(stage)}>
                  {label}<strong>{duration(stages[stage])}</strong>
                </button>
          })}
          <div className="timer-split"><span><RevisionIcon name="target" size={24} />Problem solving</span><strong>{duration(problemSolving)}</strong></div>
        </div>
        {!completion && <div className="panel timer-controls">
          <button type="button" className="button secondary" disabled={busy || !canSave}
            aria-label={activeTimer ? 'Pause timer' : hasTimed ? 'Resume timer' : 'Start timer'} onClick={() => changeTimer('toggle')}>
            {activeTimer ? <RevisionIcon name="pause" size={17} /> : <Play size={16} />} {activeTimer ? 'Pause' : hasTimed ? 'Resume' : 'Start'}
          </button>
          <button type="button" className="button secondary" aria-label="Stop timer" disabled={busy || !canSave || !hasTimed || timer?.stopped}
            onClick={() => changeTimer('stop')}><Square size={15} /> Stop</button>
          <button type="button" className="button secondary" disabled={busy || !canSave || !hasTimed} onClick={() => changeTimer('reset')}>
            <RotateCw size={17} /> Reset timer
          </button>
        </div>}
        {unassigned > 0 && <p className="helper timer-legacy">Time from before stage tracking <strong>{duration(unassigned)}</strong></p>}
      </section>}
      <Section title="Predicted recall score" icon={<RevisionIcon name="prediction" size={23} />} className="prediction-panel">
        <fieldset className="prediction" disabled={locked} aria-label="Predicted recall score">
          {Array.from({ length: 9 }, (_, i) => <label key={i}><input type="radio" name="predicted" value={i} checked={value.predicted === i} onChange={() => change({ ...draft, predicted: i })} /><span>{i}</span></label>)}
        </fieldset>
      </Section>
      <div className="recall-assessment">
        <Section title="Recall checkpoints" icon={<ClipboardList size={25} />} action={<div className="form-actions">
          <span className="sr-only" role="status">{score(value.checks)} / 8</span>
          {!completion && <button type="button" className="button primary compact" disabled={writingDisabled} onClick={saveProgress}><Save size={16} /> Save progress</button>}
        </div>}>
          <div className="checkpoint-recall">
            {reviewingHighlights
              ? <RecallHighlighter text={checkpointRecall} ranges={highlights} disabled={locked || Boolean(voice.state)}
                change={saveHighlights} edit={() => setReviewHighlightMode(false)} />
              : noteEditor('checkpoint-recall', 'Checkpoint recall note', checkpointRecall, locked, updateCheckpointRecall, { maxLength: CHECKPOINT_RECALL_LIMIT })}
          </div>
          <div className="assessment-head checkpoint-columns" aria-hidden="true"><span>#</span><span>Checkpoint</span><span>Review note</span><span>Recall result</span></div>
          <div className="check-list">{assessment('checks', checkpointLabels)}</div>
        </Section>
        <div className="revision-lower">
          <Section title="Follow-ups" icon={<MessageSquare size={24} />}>
            <span className="sr-only" role="status">{score(value.followups)} / 5</span>
            <div className="assessment-head followup-columns" aria-hidden="true"><span>#</span><span>Recall note</span><span>Review note</span><span>Recall result</span></div>
            <div className="check-list followup-list">{assessment('followups', FOLLOW_UPS)}</div>
          </Section>
          <Section title="Revision details" icon={<FileText size={24} />} className="revision-details">
            <div className="form-grid">
              <label className="revision-field"><span>Minutes taken</span><input type="number" min="1" max="1440" value={value.minutes ?? (timer ? timerMinutes(timer, clock) ?? '' : '')} disabled={locked}
                onChange={event => change({ ...draft, minutes: event.target.value ? event.target.valueAsNumber : null })} />
                {timer && value.minutes === null && elapsedMs > 0 && <small className="timer-minutes-hint" aria-hidden="true">(auto-filled from total: {duration(elapsedMs)})</small>}
              </label>
              <label className="revision-field"><span>Revision date</span><span className="revision-date-input">
                <span aria-hidden="true"><Calendar size={17} />{value.actualDate || '—'}<ChevronDown size={17} /></span>
                <input type="date" aria-label="Actual revision date" max={todayAt()} value={value.actualDate} disabled={locked}
                  onChange={event => change({ ...draft, actualDate: event.target.value })} />
              </span></label>
              <div className="wide revision-note-field">
                <label className="revision-notes-label" htmlFor="general">Revision notes</label>
                {noteEditor('general', 'Revision notes', value.notes, locked,
                  update => change(current => ({ ...current, notes: update(current.notes) })), { maxLength: 5000 })}
              </div>
            </div>
            {completion && <div className="completion-details">
              <span>Prediction gap <strong>{completion.predicted - score(completion.checks)}</strong></span>
              <span>{isSlow(completion, revision) ? 'Time limit exceeded' : 'Within time limit'}</span>
              {completion.peeked && <span>Answer viewed</span>}
            </div>}
            <div className="revision-coding">
              <h3><CodeXml size={24} /> Coding result</h3>
            <div className="coding-options" role="group" aria-label="Coding result">
              {(Object.keys(CODING_RESULTS) as CodingResult[]).map(result =>
                <button key={result} type="button" className={'result-choice ' + result}
                  aria-pressed={value.codingResult === result} disabled={busy}
                  onClick={() => change(current => ({ ...current, codingResult: current.codingResult === result ? undefined : result }))}>
                  {result === 'full' ? <Check size={16} /> : result === 'partial' ? <PartialRecallIcon /> : <X size={16} />}
                  {CODING_RESULTS[result]}
                </button>)}
            </div>
            </div>
          </Section>
        </div>
      </div>
      <div className={'revision-actions' + (completion ? ' completed-actions' : '')}>
        <button type="button" className="button secondary" disabled={!completion && !hasRecallNotes(value.recallNotes)} onClick={() => void copyRecall()}>
          <Files size={23} /> {completion ? 'Copy assessment report' : 'Copy recall for scoring'}
        </button>
        {completion ? <button type="submit" className="button primary" disabled={writingDisabled || (!draft.review && !marksChanged)}>
          <Save size={17} /> {marksChanged ? 'Save changes' : 'Save review notes'}
        </button> : <>
          <button type="button" className="button primary" disabled={writingDisabled} onClick={event => {
            if (event.currentTarget.form?.reportValidity()) void save(false)
          }}><Check size={23} /> Complete revision</button>
          <button type="button" className="button primary" disabled={writingDisabled} onClick={event => {
            if (event.currentTarget.form?.reportValidity()) void save(true)
          }}><FastForward size={23} /> Complete &amp; next pending</button>
        </>}
        {copyStatus?.id === revision.id && <span className="helper" role="status">{copyStatus.message}</span>}
      </div>
      {!voice.available && <p className="helper">
        If your keyboard has a microphone, you can use it in any note field.
      </p>}
    </form>
  </>
}

export function NewProblems({ tracker, register, busy, canSave, report }: {
  tracker: Tracker; register: (registration: Registration, attempt: string) => Promise<boolean>
  busy: boolean; canSave: boolean; report: (message: string) => void
}) {
  const [title, setTitle] = useState('')
  const [chosen, setChosen] = useState<Problem>()
  const [solved, setSolved] = useState(todayAt)
  const [open, setOpen] = useState(false)
  const [active, setActive] = useState(-1)
  const attempt = useRef('')
  const results = searchCatalog(combinedCatalog(tracker.catalog), title)
  const duplicate = chosen && tracked(tracker).has(chosen.number)
  const show = open && !chosen && title.trim().length > 0
  function choose(problem: Problem) {
    setChosen(problem)
    setTitle(problem.name)
    setOpen(false)
    attempt.current = crypto.randomUUID()
  }
  function keyboard(event: KeyboardEvent<HTMLInputElement>) {
    if (event.key === 'Escape') { setOpen(false); return }
    if (!results.length || chosen) return
    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      event.preventDefault()
      setOpen(true)
      setActive(i => event.key === 'ArrowDown' ? Math.min(results.length - 1, i + 1) : Math.max(0, i - 1))
    }
    if (event.key === 'Enter' && show && active >= 0) { event.preventDefault(); choose(results[active]) }
  }
  return <>
    <div className="page-heading"><div><h1>New Problems</h1><p>Register solved problems once their five permanent follow-ups are documented.</p></div></div>
    <div className="register-grid"><Section title="Register a solved problem" icon={<PlusCircle size={20} />} className="register-panel">
      <form className="form-grid" onSubmit={async event => {
        event.preventDefault()
        if (!chosen || duplicate || !dateValid(solved) || solved > todayAt()) { report('Select a verified catalog entry and a valid solved date.'); return }
        if (await register({ number: chosen.number, name: chosen.name, difficulty: chosen.difficulty, solved }, attempt.current)) {
          setChosen(undefined); setTitle(''); setSolved(todayAt())
        }
      }}>
        <div className="field wide"><label htmlFor="problem-title">Problem name</label>
          <div className="combo">
            <Search className="search-icon" size={18} />
            <input id="problem-title" role="combobox" autoComplete="off" aria-autocomplete="list" aria-controls="problem-options" aria-expanded={show}
              aria-activedescendant={show && active >= 0 ? 'problem-option-' + active : undefined} placeholder="Search by problem title"
              value={title} onKeyDown={keyboard} onFocus={() => setOpen(true)} onBlur={() => setOpen(false)}
              onChange={event => { setTitle(event.target.value); setChosen(undefined); setOpen(true); setActive(-1) }} />
            {show && <ul id="problem-options" className="options" role="listbox" aria-label="Matching problem titles">
              {results.length ? results.map((problem, i) => <li id={'problem-option-' + i} role="option" aria-selected={active === i} key={problem.number}
                onMouseDown={event => event.preventDefault()} onClick={() => choose(problem)}><span>#{problem.number}</span> {problem.name}</li>)
                : <li role="option" aria-disabled="true" aria-selected="false">No verified matches. Extend the catalog in Settings.</li>}
            </ul>}
          </div>
          {chosen && <small className="catalog-selection"><Check size={16} /> #{chosen.number} {chosen.name}<DifficultyLabel difficulty={chosen.difficulty} /></small>}
        </div>
        <label className="wide">Solved date<input type="date" required max={todayAt()} value={solved} onChange={event => setSolved(event.target.value)} /></label>
        {duplicate && <div className="wide"><Notice kind="error">This problem is already in your workspace.</Notice></div>}
        <div className="wide"><button className="button primary" disabled={busy || !canSave || Boolean(duplicate) || !chosen}>Register problem <ArrowRight size={16} /></button></div>
      </form>
    </Section>
    <Section title="Solved problem register" icon={<ListChecks size={20} />} className="solved-register">
      {tracker.registrations.length ? <DataTable label="Solved problem register" columns={['Problem', 'Difficulty', 'Solved']}>
        {[...tracker.registrations].sort((a, b) => b.solved.localeCompare(a.solved)).map(problem =>
          <tr key={problem.number}><th scope="row"><ProblemName {...problem} /></th>
            <td><DifficultyLabel difficulty={problem.difficulty} /></td><td><time dateTime={problem.solved}>{dateLabel(problem.solved)}</time></td>
          </tr>)}
      </DataTable> : <Empty title="No solved problems registered" />}
    </Section></div>
  </>
}

function download(data: unknown, name: string) {
  const url = URL.createObjectURL(new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' }))
  const link = document.createElement('a')
  link.href = url; link.download = name; link.click()
  window.setTimeout(() => URL.revokeObjectURL(url), 1000)
}
export async function readFile(event: ChangeEvent<HTMLInputElement>) {
  const file = event.target.files?.[0]
  event.target.value = ''
  if (!file) return undefined
  if (file.size > 2_000_000) throw new Error('The JSON file exceeds 2 MB.')
  return JSON.parse(await file.text()) as unknown
}

export function Planning({ tracker, busy, canSave, savePlan, openSheet, drill, report }: {
  tracker: Tracker; busy: boolean; canSave: boolean; savePlan: (plan: unknown) => Promise<boolean>; openSheet?: string
  drill: (start: string) => void; report: (message: string, error?: boolean) => void
}) {
  const [raw, setRaw] = useState('')
  const [preview, setPreview] = useState<ReturnType<typeof validatePlan>>()
  const candidates = recommendations(tracker)
  const entries = Object.values(tracker.completions)
  const weak = weakest(entries)
  const last = tracker.weeks.at(-1)
  const next = last ? addDays(last.start, 7) : undefined
  const mock = next ? mockCandidate(tracker, addDays(next, 6)) : undefined
  const drillDate = next && weak !== null ? next : undefined
  const due = pending(tracker)
  const stats = aggregate(entries)
  const completedRevisions = activeRevisions(tracker).filter(r => tracker.completions[r.id])
  const handoff = {
    timezone: 'America/Los_Angeles', dailyBudget: 60, weeklyBudget: 420, nextWeekStart: next,
    historicalWeeks: tracker.weeks, completedRevisions: completedRevisions.map(r => ({
      ...r, assessment: tracker.completions[r.id], reviewNotes: tracker.reviews[r.id]?.notes,
    })),
    outstandingRevisions: due, newProblems: tracker.registrations, retentionRecommendations: candidates,
    firstRevisionCandidates: candidates.filter(p => p.reason === 'First revision'),
    earlyRetryCandidates: candidates.filter(p => p.streak === 0 && p.reason !== 'First revision'),
    weakestCheckpoint: weak === null ? null : CHECKPOINTS[weak], checkpointHitRates: stats.checkpoints,
    followUpHitRates: stats.followups, predictionGap: stats.gap,
    timeEfficiency: { averageMinutes: stats.minutes, withinLimit: completedRevisions.length ? completedRevisions.filter(r => !isSlow(tracker.completions[r.id], r)).length / completedRevisions.length : null },
    proposedSundayMock: mock ?? null, proposedDrill: drillDate ? { date: drillDate, checkpoint: weak, minutes: 10 } : null,
    planFormat: { start: 'YYYY-MM-DD (Monday)', revisions: [{ date: 'YYYY-MM-DD', number: 0, mock: false, carryId: 'Use original id for a carried revision' }], drill: { date: 'YYYY-MM-DD (weekday)', checkpoint: 'Zero-based checkpoint index, omit for Week 1 or no misses' } },
  }
  return <div className="workspace-page fit-page planning-page">
    <div className="page-heading"><div><h1>Weekly Planning</h1><p>Review recommendations, share your handoff in ChatGPT, and import an approved plan.</p></div>
    {openSheet && <a className="button secondary" href={openSheet} target="_blank" rel="noreferrer">Open Google Sheet <ExternalLink size={15} /></a>}</div>
    <div className="two-col planning-grid">
      <Section title="Planning handoff" icon={<ClipboardList size={20} />} className="planning-handoff" detail="Includes private history and recommendations. Share with your own ChatGPT account.">
        <div className="stat-row"><span>Outstanding revisions</span><strong>{due.length}</strong></div>
        <div className="stat-row"><span>Weakest checkpoint</span><strong>{weak === null ? 'N/A' : CHECKPOINTS[weak]}</strong></div>
        <div className="stat-row"><span>Average prediction gap</span><strong>{format(stats.gap)}</strong></div>
        <div className="stat-row"><span>Proposed Sunday mock</span><strong>{mock?.name ?? 'N/A'}</strong></div>
        <div className="stat-row"><span>Proposed 10-minute drill</span><strong>{drillDate && weak !== null ? CHECKPOINTS[weak] : 'N/A'}</strong></div>
        <div className="form-actions inline">
          <button className="button secondary compact" disabled={!canSave} onClick={async () => {
            try { await navigator.clipboard.writeText(JSON.stringify(handoff, null, 2)); report('Handoff copied.') }
            catch { report('Clipboard unavailable. Download the handoff instead.', true) }
          }}><Clipboard size={15} /> Copy handoff</button>
          <button className="button secondary compact" disabled={!canSave} onClick={() => download(handoff, 'weekly-handoff.json')}><Download size={15} /> Download JSON</button>
        </div>
      </Section>
      <Section title="Import approved plan" icon={<FileUp size={20} />} className="plan-import" detail="Review the plan before creating a weekly tab in your private tracker.">
        <div className="form-grid">
          <label className="wide">Approved plan JSON<textarea className="plan-json" value={raw} rows={5} spellCheck={false} placeholder={'{ "start": "YYYY-MM-DD", "revisions": [ … ] }'}
            onChange={event => { setRaw(event.target.value); setPreview(undefined) }} /></label>
          <label className="file-control"><FileUp size={16} /> Choose JSON file
            <input type="file" accept=".json,application/json" onChange={async event => {
              try { const data = await readFile(event); if (data !== undefined) { setRaw(JSON.stringify(data, null, 2)); setPreview(undefined) } }
              catch { report('Choose a valid JSON plan file under 2 MB.', true) }
            }} />
          </label>
          <div><button className="button secondary" disabled={busy || !canSave || !raw.trim()} onClick={() => {
            try { setPreview(validatePlan(JSON.parse(raw), tracker, combinedCatalog(tracker.catalog))) }
            catch (error) { setPreview(undefined); report(error instanceof Error ? error.message : 'Invalid plan.', true) }
          }}>Review plan</button></div>
        </div>
      </Section>
    </div>
    {preview && <Section title={'Plan preview · ' + dateRange(preview.plan.start)} icon={<CalendarRange size={20} />} className="plan-preview-panel">
      <div className="plan-days">
        {daysOf(preview.plan.start).map(date => {
          const revisions = preview.revisions.filter(revision => revision.slot === date)
          const drillHere = preview.plan.drill?.date === date ? preview.plan.drill : undefined
          return <section key={date}>
            <h3>{dateLabel(date, { weekday: 'short', month: 'short', day: 'numeric' })}</h3>
            <ul>
              {revisions.map(revision => <li key={revision.id}><strong>{revision.name}</strong><small>{revision.limit} min{revision.type === 'Mock' ? ' · Sunday mock' : ''}</small></li>)}
              {drillHere && <li><strong>{CHECKPOINTS[drillHere.checkpoint]} drill</strong><small>10 min</small></li>}
              {!revisions.length && !drillHere && <li>—</li>}
            </ul>
          </section>
        })}
      </div>
      <div className="plan-preview-actions">
        <strong>{preview.revisions.length} revisions · {preview.revisions.reduce((sum, revision) => sum + revision.limit, 0) + (preview.plan.drill ? 10 : 0)} planned minutes</strong>
        <button className="button primary" disabled={busy || !canSave} onClick={async () => {
          if (await savePlan(preview.plan)) { setPreview(undefined); setRaw('') }
        }}><Check size={16} /> Approve and import</button>
      </div>
    </Section>}
    <Section title="Revision recommendations" icon={<Target size={20} />} detail="Based on actual revision dates and recall outcomes.">
      {candidates.length ? <DataTable label="Revision recommendations" columns={['Problem', 'Reason', 'Suggested date']}>
        {candidates.map(problem => <tr key={problem.number}><th scope="row"><ProblemName {...problem} /></th>
          <td>{problem.reason}</td><td>{dateLabel(problem.date)}</td></tr>)}
      </DataTable> : <Empty title="No unscheduled candidates" detail="Newly solved and completed problems will appear here when eligible." />}
    </Section>
    {tracker.weeks.some(week => week.drill) && <Section title="Checkpoint drills" icon={<ListChecks size={20} />}>
      <DataTable label="Checkpoint drills" columns={['Week', 'Checkpoint', 'Scheduled', 'Duration', 'Status']}>
        {tracker.weeks.map(week => {
          const item = week.drill
          return item && <tr key={week.start}><th scope="row">{week.title}</th>
            <td>{CHECKPOINTS[item.checkpoint]}</td><td>{dateLabel(item.date)}</td><td>10 min</td>
            <td>{item.completed ? <span className="pill positive">Completed</span> : <button className="button secondary compact"
              disabled={busy || !canSave || item.date > todayAt()} onClick={() => drill(week.start)}>Mark complete</button>}</td>
          </tr>
        })}
      </DataTable>
    </Section>}
  </div>
}

export function History({ tracker, open }: { tracker: Tracker; open: (revision: Revision) => void }) {
  const [filter, setFilter] = useState('')
  return <>
    <div className="page-heading"><div><h1>Revision History</h1><p>Review completed, pending and carried revisions by week.</p></div>
      <select aria-label="Filter history by week" value={filter} onChange={event => setFilter(event.target.value)}>
        <option value="">All weeks</option>{tracker.weeks.map(w => <option key={w.start} value={w.start}>{w.title}</option>)}
      </select>
    </div>
    {tracker.weeks.length ? [...tracker.weeks].reverse().filter(week => !filter || week.start === filter).map(week =>
      <Section key={week.start} title={week.title} icon={<CalendarRange size={20} />} detail={dateRange(week.start)}>
        <DataTable label={week.title} columns={['Problem', 'Scheduled', 'Completed or moved', 'Recall', 'Status']} className="history-table">
          {week.revisions.map(revision => {
            const completion = tracker.completions[revision.id]
            return <tr key={revision.id}>
              <th scope="row">{revision.carriedTo ? <ProblemName {...revision} /> :
                <button className="table-action" onClick={() => open(revision)}><ProblemName {...revision} /><ArrowRight size={15} /></button>}</th>
              <td>{dateLabel(revision.date)}{revision.type === 'Mock' && ' · Sunday mock'}
                {!revision.carriedTo && revision.slot !== revision.date && <small>Moved to {dateLabel(revision.slot)}</small>}</td>
              <td>{revision.carriedTo ? 'Carried to ' + dateLabel(revision.carriedTo) : completion ? dateLabel(completion.actualDate) : '—'}</td>
              <td className={completion ? 'score' : undefined}>{completion ? score(completion.checks) + ' / 8' : '—'}</td>
              <td>{revision.carriedTo ? <span className="pill">Carried</span> :
                <span className={completion ? 'pill positive' : 'pill'}>{completion ? 'Completed' : 'Pending'}</span>}</td>
            </tr>
          })}
        </DataTable>
      </Section>) : <Section title="Weekly records" icon={<CalendarRange size={20} />}><Empty title="No revision history" detail="Approved plans and assessments are stored by week." /></Section>}
  </>
}
