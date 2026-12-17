import { useEffect, useRef, useState } from 'react'
import type { ChangeEvent, KeyboardEvent, SetStateAction } from 'react'
import { flushSync } from 'react-dom'
import { ArrowRight, Check, ChevronLeft, Clipboard, Clock3, Download, ExternalLink, FileUp, Highlighter, Hourglass, Info, ListChecks, Maximize2, Mic, Minimize2, Save, Search, Square, Video, X } from 'lucide-react'
import { combinedCatalog, searchCatalog } from './catalog'
import {
  type Completion, type Draft, type Problem, type RecallHighlight, type Registration, type Revision, type SavedReview, type SavedTimer, type Tracker,
  activeRevisions, addDays, aggregate, CHECKPOINTS, CHECKPOINT_RECALL_LIMIT, CODING_RESULTS, type CodingResult, dateLabel, dateRange, dateValid, daysOf, emptyRecallNotes, FOLLOW_UPS, hasRecallNotes, isSlow, RECALL_NOTE_LIMIT,
  mockCandidate, pending, RECALL_HIGHLIGHT_LIMIT, recallPoint, recommendations, score, timerElapsed, timerMinutes, todayAt, tracked, validatePlan, weakest,
} from './model'
import { CompletionStatus, DifficultyLabel, Empty, format, Notice, RevisionRow, Section } from './ui'
import { useDictation } from './dictation'
import { addRecallHighlight, moveRecallHighlights, RecallHighlighter } from './recall-highlights'

export function freshDraft(date = todayAt()): Draft {
  return { predicted: null, checks: Array<boolean>(8).fill(false), followups: Array<boolean>(5).fill(false), minutes: null, notes: '', actualDate: date, peeked: false }
}

function PartialRecallIcon() {
  return <svg className="partial-icon" width="18" height="18" viewBox="0 0 20 20" aria-hidden="true">
    <path d="M10 2.5a7.5 7.5 0 0 0 0 15Z" fill="currentColor" />
    <circle cx="10" cy="10" r="7.5" fill="none" stroke="currentColor" strokeWidth="1.8" />
  </svg>
}

type NoteSelection = { start: number; end: number }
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

export function Recall({
  revision, completion, review, draft, change, save, saveProgress, saveReview, marksChanged, timer, toggleTimer, busy, canSave, index, total, back,
}: {
  revision: Revision; completion?: Completion; review?: SavedReview; draft: Draft; change: (draft: SetStateAction<Draft>) => void
  save: (next: boolean) => Promise<boolean>; saveProgress: () => void; saveReview: () => void; marksChanged: boolean; timer?: SavedTimer; toggleTimer: () => void; busy: boolean; canSave: boolean; index: number; total: number; back: () => void
}) {
  const value = draft
  const [clock, setClock] = useState(Date.now)
  const activeTimer = timer !== undefined && timer.startedAt !== null
  useEffect(() => {
    if (!activeTimer) return
    const interval = window.setInterval(() => setClock(Date.now()), 500)
    return () => window.clearInterval(interval)
  }, [activeTimer])
  const elapsedSeconds = timer ? Math.floor(timerElapsed(timer, clock) / 1000) : 0
  const elapsedLabel = [Math.floor(elapsedSeconds / 3600), Math.floor(elapsedSeconds / 60) % 60, elapsedSeconds % 60]
    .map(unit => String(unit).padStart(2, '0')).join(':')
  const locked = busy
  const notes = value.recallNotes ?? emptyRecallNotes()
  const checkpointLabels = CHECKPOINTS.map((label, i) => 'C' + (i + 1) + '. ' + label)
  const checkpointRecall = notes.checkpointRecall ?? notes.checkpoints.flatMap((note, i) =>
    note.trim() ? [checkpointLabels[i] + ': ' + note] : []).join('\n\n')
  const highlights = notes.checkpointHighlights ?? []
  const [reviewHighlightMode, setReviewHighlightMode] = useState<boolean>()
  const reviewingHighlights = reviewHighlightMode ?? highlights.length > 0
  const reviewNotes = draft.review?.notes ?? review?.notes ?? emptyRecallNotes()
  const voice = useDictation()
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
        ...(completion?.notes.trim() ? ['Revision notes: ' + completion.notes] : []),
      ].join('\n\n'))
      setCopyStatus({ id: revision.id, message: completion ? 'Assessment report copied.' : 'Recall notes copied.' })
    } catch {
      setCopyStatus({ id: revision.id, message: 'Clipboard unavailable. You can select and copy your notes.' })
    }
  }
  function noteEditor(field: string, label: string, note: string, disabled: boolean, update: (transform: (value: string) => string) => void, maxLength = RECALL_NOTE_LIMIT, rows = 2) {
    const microphone = voice.state?.field === field ? voice.state : undefined
    const dictate = () => {
      if (microphone) { voice.stop(); return }
      const editor = document.getElementById(field) as HTMLTextAreaElement | null
      if (!editor) return
      const selection = selections.current[field] ?? { start: note.length, end: note.length }
      editor.focus({ preventScroll: true })
      editor.setSelectionRange(selection.start, selection.end)
      const live: LiveNote = { editor, editedInterim: false }
      dictationEditor.current = live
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
    return <>
      <div className={'recall-note-entry' + (field === 'checkpoint-recall' ? ' checkpoint-recall-entry' : '')}>
        {field === 'checkpoint-recall' && <label className="note-label" htmlFor={field}>Recall note</label>}
        <div className="resizable-note">
          <textarea id={field} ref={field === 'review-C1' ? firstReviewNote : undefined} rows={expanded[field] ? rows + 6 : rows}
            aria-label={label} placeholder={field === 'checkpoint-recall' ? 'Explain your full approach, from brute force to edge cases.' : field === 'general' ? 'Additional observations' : field.startsWith('review') ? 'Correction or missed point' : 'Recall note'}
            maxLength={maxLength} readOnly={disabled} value={note}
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
            <Highlighter size={16} aria-hidden="true" /> Highlight
          </button>}
          {voice.available && !disabled && <button type="button" className="dictation-button"
            aria-label={(microphone ? 'Stop dictation for ' : 'Dictate ') + label}
            aria-pressed={Boolean(microphone)} title={microphone ? 'Stop dictation' : 'Dictate note'}
            disabled={Boolean(voice.state && !microphone) || microphone?.phase === 'stopping'}
            onClick={dictate}>
            {microphone ? <Square size={15} aria-hidden="true" /> : <Mic size={17} aria-hidden="true" />}
            {field === 'checkpoint-recall' && (microphone ? 'Stop' : 'Dictate')}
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
      {kind === 'followups' && <div className={'check-option' + state}>{label}</div>}
      <div className="point-notes">
        {kind === 'checks' ? <div className={'check-option' + state}>{label}</div> : <div className="point-note">
          <label className="note-label" htmlFor={'recall-' + point}>Recall note</label>
          {noteEditor('recall-' + point, label + ' recall note', note, locked, updateNote)}
        </div>}
        <div className="point-note">
          <label className="note-label" htmlFor={'review-' + point}>Review note</label>
          {noteEditor('review-' + point, label + ' review note', reviewNotes[noteKind][i], busy || (!completion && value.predicted === null), updateReview)}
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
    <button className="back-link" onClick={back}><ChevronLeft size={17} /> Today’s revisions</button>
    <div className="page-heading recall-heading"><div><h1>Quick Revision</h1><p>{total > 0 && index >= 0 ? 'Revision ' + (index + 1) + ' of ' + total : 'Active recall and follow-up assessment'}</p></div></div>
    <form onSubmit={event => {
      event.preventDefault()
      if (writingDisabled) return
      if (completion) saveReview()
      else saveProgress()
    }} className="recall-form">
      <div className={'panel problem-heading ' + (revision.type === 'Mock' ? 'mock-card' : '')}>
        <span className="week-icon">{revision.type === 'Mock' ? <Video size={21} /> : <ListChecks size={21} />}</span>
        <div><div className="problem-no">#{revision.number}{revision.type === 'Mock' ? ' · Sunday mock' : ''}</div><h2>{revision.name}</h2>
          <p><span>Scheduled {dateLabel(revision.date, { dateStyle: 'medium' })}</span><span><Clock3 size={14} /> {revision.limit} min limit</span></p>
          {revision.slot !== revision.date && <p>Carried to {dateLabel(revision.slot)}</p>}</div>
        <CompletionStatus revision={revision} completion={completion} />
      </div>
      {!completion && <Section title="Revision timer" className="revision-timer">
        <Hourglass size={18} aria-hidden="true">
          <path d="M12 17h.01 M12 20h.01" />
        </Hourglass>
        <span className="timer-display" role="timer" aria-label="Elapsed time">{elapsedLabel}</span>
        <button type="button" className="button secondary" disabled={busy || !canSave} onClick={toggleTimer}>
          {activeTimer ? 'Pause timer' : timer ? 'Resume timer' : 'Start timer'}
        </button>
      </Section>}
      <Section title="Predicted recall" className="prediction-panel">
        <fieldset className="prediction" disabled={locked} aria-label="Predicted recall score">
          {Array.from({ length: 9 }, (_, i) => <label key={i}><input type="radio" name="predicted" value={i} checked={value.predicted === i} onChange={() => change({ ...draft, predicted: i })} /><span>{i}</span></label>)}
        </fieldset>
      </Section>
      <div className="recall-assessment">
        <Section title="Recall checkpoints" action={<span className="pill">{score(value.checks)} / 8</span>}>
          <div className="checkpoint-recall">
            {reviewingHighlights
              ? <RecallHighlighter text={checkpointRecall} ranges={highlights} disabled={locked || Boolean(voice.state)}
                change={saveHighlights} edit={() => setReviewHighlightMode(false)} />
              : noteEditor('checkpoint-recall', 'Checkpoint recall note', checkpointRecall, locked, updateCheckpointRecall, CHECKPOINT_RECALL_LIMIT, 6)}
            {!completion && <div className="form-actions">
              <button type="button" className="button primary" disabled={writingDisabled} onClick={saveProgress}><Save size={16} /> Save progress</button>
            </div>}
          </div>
          <div className="check-list">{assessment('checks', checkpointLabels)}</div>
        </Section>
        <Section title="Permanent follow-ups" action={<span className="pill">{score(value.followups)} / 5</span>}>
          <div className="check-list">{assessment('followups', FOLLOW_UPS)}</div>
        </Section>
      </div>
      <Section title="Revision details">
        <div className="form-grid">
          <label>Minutes taken<input type="number" min="1" max="1440" value={value.minutes ?? (timer ? timerMinutes(timer, clock) ?? '' : '')} disabled={locked}
            onChange={event => change({ ...draft, minutes: event.target.value ? event.target.valueAsNumber : null })} /></label>
          <label>Actual revision date<input type="date" max={todayAt()} value={value.actualDate} disabled={locked}
            onChange={event => change({ ...draft, actualDate: event.target.value })} /></label>
          <div className="wide">
            <label className="revision-notes-label" htmlFor="general">Revision notes</label>
            {noteEditor('general', 'Revision notes', value.notes, locked,
              update => change(current => ({ ...current, notes: update(current.notes) })), 5000, 4)}
          </div>
        </div>
        {completion ? <div className="completion-details">
          <span>Prediction gap <strong>{completion.predicted - score(completion.checks)}</strong></span>
          <span>{isSlow(completion, revision) ? 'Time limit exceeded' : 'Within time limit'}</span>
          {completion.peeked && <span>Answer viewed</span>}
        </div> : <div className="recall-note">
          <Info size={16} /><span>{draft.peeked ? 'Answer viewed. Revisit this problem on another day.' : 'If you viewed the answer externally, record it here before saving.'}</span>
          <button type="button" className="button secondary compact" aria-pressed={draft.peeked} disabled={busy}
            onClick={() => change({ ...draft, peeked: !draft.peeked })}>{draft.peeked ? 'Undo viewed status' : 'Record answer viewed'}</button>
        </div>}
      </Section>
      <Section title="Coding result">
        <div className="coding-options" role="group" aria-label="Coding result">
          {(Object.keys(CODING_RESULTS) as CodingResult[]).map(result =>
            <button key={result} type="button" className={'result-choice ' + result}
              aria-pressed={value.codingResult === result} disabled={busy}
              onClick={() => change(current => ({ ...current, codingResult: current.codingResult === result ? undefined : result }))}>
              {result === 'full' ? <Check size={16} /> : result === 'partial' ? <PartialRecallIcon /> : <X size={16} />}
              {CODING_RESULTS[result]}
            </button>)}
        </div>
      </Section>
      {!completion && <div className="form-actions">
        <button type="button" className="button secondary" disabled={writingDisabled} onClick={event => {
          if (event.currentTarget.form?.reportValidity()) void save(false)
        }}><Save size={16} /> Complete revision</button>
        <button type="button" className="button secondary" disabled={writingDisabled} onClick={event => {
          if (!event.currentTarget.form?.reportValidity()) return
          focusReview.current = true
          void save(false).then(saved => { if (!saved) focusReview.current = false })
        }}>Complete &amp; review notes</button>
        <button type="button" className="button secondary" disabled={writingDisabled} onClick={event => {
          if (event.currentTarget.form?.reportValidity()) save(true)
        }}>Complete &amp; next pending <ArrowRight size={16} /></button>
      </div>}
      {completion && <div className="form-actions">
        <button type="submit" className="button primary" disabled={writingDisabled || (!draft.review && !marksChanged)}>
          <Save size={16} /> {marksChanged ? 'Save changes' : 'Save review notes'}
        </button>
      </div>}
      {(completion || hasRecallNotes(value.recallNotes)) && <div className="recall-copy">
        <button type="button" className="button secondary compact" onClick={() => void copyRecall()}>
          <Clipboard size={15} /> {completion ? 'Copy assessment report' : 'Copy recall for scoring'}
        </button>
        {copyStatus?.id === revision.id && <span className="helper" role="status">{copyStatus.message}</span>}
      </div>}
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
    <Section title="Register a solved problem" className="register-panel">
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
    <Section title="Solved problem register" className="record-list solved-register">
      {tracker.registrations.length ? [...tracker.registrations].sort((a, b) => b.solved.localeCompare(a.solved)).map(problem =>
        <div className="stat-row" key={problem.number}>
          <strong>#{problem.number} · {problem.name}</strong>
          <DifficultyLabel difficulty={problem.difficulty} />
          <time dateTime={problem.solved}>{dateLabel(problem.solved)}</time>
        </div>)
        : <Empty title="No solved problems registered" />}
    </Section>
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
  return <>
    <div className="page-heading"><div><h1>Weekly Planning</h1><p>Review recommendations, share your handoff in ChatGPT, and import an approved plan.</p></div>
    {openSheet && <a className="button secondary" href={openSheet} target="_blank" rel="noreferrer">Open Google Sheet <ExternalLink size={15} /></a>}</div>
    <div className="two-col planning-grid">
      <Section title="Planning handoff" className="record-list" detail="Includes private history and recommendations. Share with your own ChatGPT account.">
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
      <Section title="Import approved plan" detail="Review the plan before creating a weekly tab in your private tracker.">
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
        {preview && <div className="plan-preview">
          <h3>{dateRange(preview.plan.start)}</h3>
          <p>{preview.revisions.length} revisions · {preview.revisions.reduce((sum, r) => sum + r.limit, 0) + (preview.plan.drill ? 10 : 0)} planned minutes</p>
          {daysOf(preview.plan.start).map(date => <div className="stat-row" key={date}><span>{dateLabel(date, { weekday: 'short', month: 'short', day: 'numeric' })}</span>
            <span>{preview.revisions.filter(r => r.slot === date).map(r => r.name + (r.type === 'Mock' ? ' (mock)' : '')).join(', ') || '—'}{preview.plan.drill?.date === date ? ' · 10-minute drill' : ''}</span></div>)}
          <button className="button primary" disabled={busy || !canSave} onClick={async () => {
            if (await savePlan(preview.plan)) { setPreview(undefined); setRaw('') }
          }}><Check size={16} /> Approve and import</button>
        </div>}
      </Section>
    </div>
    <Section title="Revision recommendations" detail="Based on actual revision dates and recall outcomes.">
      {candidates.length ? candidates.map(p => <div key={p.number} className="stat-row"><span><strong>{p.name}</strong><small>{p.reason}</small></span><span>{dateLabel(p.date)}</span></div>)
        : <Empty title="No unscheduled candidates" detail="Newly solved and completed problems will appear here when eligible." />}
    </Section>
    {tracker.weeks.some(w => w.drill) && <Section title="Checkpoint drills">
      {tracker.weeks.filter(w => w.drill).map(w => <div className="stat-row" key={w.start}><span>{w.title} · {CHECKPOINTS[w.drill!.checkpoint]}<small>{dateLabel(w.drill!.date)} · 10 min</small></span>
        {w.drill!.completed ? <span className="pill positive">Completed</span> : <button className="button secondary compact" disabled={busy || !canSave || w.drill!.date > todayAt()} onClick={() => drill(w.start)}>Mark complete</button>}</div>)}
    </Section>}
  </>
}

export function History({ tracker, open }: { tracker: Tracker; open: (revision: Revision) => void }) {
  const [filter, setFilter] = useState('')
  return <>
    <div className="page-heading"><div><h1>Revision History</h1><p>Review completed, pending and carried revisions by week.</p></div>
      <select aria-label="Filter history by week" value={filter} onChange={event => setFilter(event.target.value)}>
        <option value="">All weeks</option>{tracker.weeks.map(w => <option key={w.start} value={w.start}>{w.title}</option>)}
      </select>
    </div>
    {tracker.weeks.length ? [...tracker.weeks].reverse().filter(w => !filter || w.start === filter).map(w => <Section key={w.start} title={w.title} detail={dateRange(w.start)} className="record-list">
      {w.revisions.map(revision => revision.carriedTo ? <div className="stat-row" key={revision.id}><span>#{revision.number} · {revision.name}</span><span>Carried to {dateLabel(revision.carriedTo)}</span></div>
        : <RevisionRow key={revision.id} revision={revision} completion={tracker.completions[revision.id]} open={() => open(revision)} showStatus />)}
    </Section>) : <Section title="Weekly records"><Empty title="No revision history" detail="Approved plans and assessments are stored by week." /></Section>}
  </>
}
