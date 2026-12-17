import { Fragment, useRef, useState } from 'react'
import { Eraser, Highlighter, Pencil } from 'lucide-react'
import { RECALL_HIGHLIGHT_LIMIT, type RecallHighlight } from './model'

export function addRecallHighlight(ranges: RecallHighlight[], selection: RecallHighlight) {
  const merged: RecallHighlight[] = []
  for (const [start, end] of [...ranges, selection].sort((a, b) => a[0] - b[0])) {
    const last = merged.at(-1)
    if (last && start <= last[1]) last[1] = Math.max(end, last[1])
    else merged.push([start, end])
  }
  return merged
}

export function moveRecallHighlights(before: string, after: string, ranges: RecallHighlight[] | undefined) {
  if (!ranges?.length || before === after) return ranges
  let start = 0
  while (start < Math.min(before.length, after.length) && before[start] === after[start]) start++
  let end = before.length
  let newEnd = after.length
  while (end > start && newEnd > start && before[end - 1] === after[newEnd - 1]) { end--; newEnd-- }
  const offset = newEnd - end
  return ranges.flatMap(([from, to]): RecallHighlight[] => {
    if (to <= start) return [[from, to]]
    if (from >= end) return [[from + offset, to + offset]]
    return []
  })
}

export function HighlightedRecall({ text, ranges }: { text: string; ranges: RecallHighlight[] }) {
  return <>{ranges.map(([start, end], index) => <Fragment key={start}>
    {text.slice(index ? ranges[index - 1][1] : 0, start)}<mark>{text.slice(start, end)}</mark>
  </Fragment>)}{text.slice(ranges.at(-1)?.[1] ?? 0)}</>
}

export function RecallHighlighter({ text, ranges, disabled, change, edit }: {
  text: string; ranges: RecallHighlight[]; disabled: boolean; change: (ranges: RecallHighlight[]) => void; edit: () => void
}) {
  const note = useRef<HTMLDivElement>(null)
  const [feedback, setFeedback] = useState('')

  function mark(remove: boolean) {
    const selection = window.getSelection()
    const content = note.current
    if (!content || !selection?.rangeCount || selection.isCollapsed) {
      setFeedback('Select words in the recall note first.')
      return
    }
    const range = selection.getRangeAt(0)
    if (!content.contains(range.startContainer) || !content.contains(range.endContainer)) {
      setFeedback('Select words in the recall note first.')
      return
    }
    const prefix = document.createRange()
    prefix.selectNodeContents(content)
    prefix.setEnd(range.startContainer, range.startOffset)
    const start = prefix.toString().length
    const end = start + range.toString().length
    const next = remove ? ranges.flatMap(([from, to]): RecallHighlight[] => {
      if (to <= start || from >= end) return [[from, to]]
      const remaining: RecallHighlight[] = []
      if (from < start) remaining.push([from, start])
      if (to > end) remaining.push([end, to])
      return remaining
    }) : addRecallHighlight(ranges, [start, end])
    if (next.length > RECALL_HIGHLIGHT_LIMIT) {
      setFeedback('This note has reached its highlight limit.')
      return
    }
    selection.removeAllRanges()
    setFeedback('')
    change(next)
  }

  return <div className="recall-review">
    <div className="recall-review-toolbar">
      <span className="note-label">Recall note</span>
      <div className="form-actions">
        <button type="button" className="button secondary compact" disabled={disabled} onMouseDown={event => event.preventDefault()}
          onClick={() => mark(false)}><Highlighter size={15} /> Highlight selection</button>
        {ranges.length > 0 && <button type="button" className="button secondary compact" disabled={disabled} onMouseDown={event => event.preventDefault()}
          onClick={() => mark(true)}><Eraser size={15} /> Remove highlight</button>}
        <button type="button" className="button secondary compact" disabled={disabled} onClick={edit}><Pencil size={15} /> Edit note</button>
      </div>
    </div>
    <div className="highlighted-recall-note" ref={note} role="region" aria-label="Recall note highlights" tabIndex={0}>
      <HighlightedRecall text={text} ranges={ranges} />
    </div>
    {feedback && <p className="helper" role="status">{feedback}</p>}
  </div>
}
