import { StrictMode, useEffect, useMemo, useRef, useState, type SetStateAction } from 'react'
import { createRoot } from 'react-dom/client'
import {
  Activity, ArrowRight, CalendarCheck, CalendarDays, CalendarRange, ChevronDown, Cloud, Database, ExternalLink, FileSpreadsheet,
  History as HistoryIcon, LayoutGrid, LogOut, Menu, Monitor, Moon, Palette, PanelLeftClose, PanelLeftOpen, PlusCircle, RefreshCw,
  Settings as SettingsIcon, Sun, X, Zap,
} from 'lucide-react'
import { Analytics, Dashboard, DayPanel } from './dashboard'
import { DailyActivity } from './activity'
import { LeetCodeMark, SheetsMark } from './brand'
import type { DateSpan } from './review-range'
import { authorize, isFreshSession, loadIdentity, type Session } from './google'
import { canRestoreGoogleSession, forgetGoogleSession, rememberGoogleSession, restoreGoogleSession } from './google-session'
import { disconnectHostedGoogle, googleStartUrl, hostedGoogle, hostedGoogleSession, readHostedGoogleResult } from './hosted-google'
import {
  activeRevisions, eligible, emptyTracker, type Completion, type Draft, type Registration, type Revision,
  type Tracker, type RevisionStage, type RevisionTimer, dateValid, todayAt, timerElapsed, timerMinutes, timerStageTimes, validateDraft, weekStart,
} from './model'
import { SheetsRepository, sheetUrl, TrackerPrivacyError } from './repository'
import { parseCatalog } from './catalog'
import { DataTable, type Destination, Empty, Notice, Section } from './ui'
import { freshDraft, History, NewProblems, Planning, readFile, Recall } from './workflows'
import './styles.css'
import './workspace-layout.css'

type Theme = 'day' | 'night' | 'system'
const clientId = import.meta.env.VITE_GOOGLE_CLIENT_ID ?? ''
const googleConfigured = hostedGoogle || Boolean(clientId)
const navigation = [
  { label: 'Overview', slug: 'overview', icon: LayoutGrid },
  { label: 'Today’s Revisions', slug: 'today', icon: CalendarDays },
  { label: 'Quick Revision', slug: 'quick-revision', icon: Zap },
  { label: 'New Problems', slug: 'new-problems', icon: PlusCircle },
  { label: 'Daily Activity', slug: 'daily-activity', icon: CalendarCheck },
  { label: 'Performance Analytics', slug: 'analytics', icon: Activity },
  { label: 'Revision History', slug: 'history', icon: HistoryIcon },
  { label: 'Weekly Planning', slug: 'weekly-planning', icon: CalendarRange },
  { label: 'Settings', slug: 'settings', icon: SettingsIcon },
] as const
function pageFromUrl(): Destination {
  const slug = new URLSearchParams(location.search).get('view')
  return navigation.find(item => item.slug === slug)?.label ?? 'Overview'
}

function pageUrl(destination: Destination) {
  const url = new URL(location.href)
  url.hash = ''
  if (destination === 'Overview') url.searchParams.delete('view')
  else url.searchParams.set('view', navigation.find(item => item.label === destination)!.slug)
  return url
}

function themePreference(): Theme {
  const stored = localStorage.getItem('slate-theme')
  return stored === 'day' || stored === 'night' ? stored : 'system'
}
function errorText(error: unknown) {
  return error instanceof Error ? error.message : 'Something went wrong. Try syncing again.'
}

function App() {
  const [theme, setTheme] = useState<Theme>(themePreference)
  const [session, setSession] = useState<Session>()
  const [restoring, setRestoring] = useState(() => hostedGoogle ? navigator.onLine : Boolean(clientId && canRestoreGoogleSession()))
  const [permission, setPermission] = useState(false)
  const [tracker, setTracker] = useState<Tracker>(emptyTracker)
  const [workbook, setWorkbook] = useState('')
  const [choices, setChoices] = useState<{ id: string; name: string }[]>([])
  const [needsCreate, setNeedsCreate] = useState(false)
  const [identityReady, setIdentityReady] = useState(false)
  const [page, setPage] = useState<Destination>(pageFromUrl)
  const [collapsed, setCollapsed] = useState(false)
  const [mobileNav, setMobileNav] = useState(false)
  const [date, setDate] = useState(todayAt)
  const [reviewRange, setReviewRange] = useState<DateSpan>()
  const [start, setStart] = useState(() => weekStart(todayAt()))
  const [selected, setSelected] = useState<string>()
  const [draftEdit, setDraft] = useState<Draft>()
  const [dirty, setDirty] = useState(false)
  const [message, setMessage] = useState<{ value: string; error: boolean }>()
  const [busy, setBusy] = useState(false)
  const [online, setOnline] = useState(navigator.onLine)
  const [update, setUpdate] = useState<ServiceWorker>()
  const lock = useRef(false)
  const attempt = useRef('')
  const progressAttempt = useRef('')
  const assessmentBase = useRef<string | undefined>(undefined)
  const progressBase = useRef<string | undefined>(undefined)
  const generation = useRef(0)
  function expireSession(authorization: Session) {
    if (!hostedGoogle) forgetGoogleSession(authorization)
    setSession(current => current === authorization ? undefined : current)
  }
  const repository = useMemo(() => session ? new SheetsRepository(session, () => expireSession(session)) : undefined, [session])
  const queue = eligible(tracker, todayAt())
  const pendingProgress = activeRevisions(tracker).find(r => {
    const savedTimer = tracker.timers?.[r.id]
    return !tracker.completions[r.id] && (tracker.progress?.[r.id] || savedTimer && (savedTimer.startedAt !== null || savedTimer.elapsedMs > 0))
  })
  const revision = activeRevisions(tracker).find(r => r.id === selected) ?? pendingProgress ?? queue[0]
  const completed = revision ? tracker.completions[revision.id] : undefined
  const progress = revision && !completed ? tracker.progress?.[revision.id] : undefined
  const timer = revision && !completed ? tracker.timers?.[revision.id] : undefined
  const draft: Draft = draftEdit ?? progress?.draft ?? completed ?? freshDraft()
  const canSave = Boolean(workbook && repository && online && permission)

  function report(value: string, error = false) { setMessage({ value, error }) }
  async function run(operation: () => Promise<void>) {
    if (lock.current) return false
    lock.current = true
    generation.current += 1
    setBusy(true)
    setMessage(undefined)
    try { await operation(); return true }
    catch (error) {
      if (error instanceof TrackerPrivacyError) { setPermission(false); setTracker(emptyTracker) }
      report(errorText(error), true)
      return false
    }
    finally { lock.current = false; setBusy(false) }
  }
  useEffect(() => {
    const media = window.matchMedia('(prefers-color-scheme: dark)')
    function apply() {
      const resolved = theme === 'system' ? media.matches ? 'night' : 'day' : theme
      document.documentElement.dataset.theme = resolved
      document.querySelector('meta[name="theme-color"]')?.setAttribute('content', resolved === 'night' ? '#1f1f1f' : '#ffffff')
    }
    localStorage.setItem('slate-theme', theme)
    apply()
    media.addEventListener('change', apply)
    return () => media.removeEventListener('change', apply)
  }, [theme])
  useEffect(() => {
    if (hostedGoogle || !clientId) return
    loadIdentity().then(() => setIdentityReady(true)).catch(() => setIdentityReady(false))
  }, [])
  useEffect(() => {
    const state = () => setOnline(navigator.onLine)
    window.addEventListener('online', state)
    window.addEventListener('offline', state)
    return () => { window.removeEventListener('online', state); window.removeEventListener('offline', state) }
  }, [])
  useEffect(() => {
    if (!dirty) return
    const warn = (event: BeforeUnloadEvent) => { event.preventDefault(); event.returnValue = '' }
    window.addEventListener('beforeunload', warn)
    return () => window.removeEventListener('beforeunload', warn)
  }, [dirty])
  useEffect(() => {
    if (!session) return
    const authorization = session
    if (!hostedGoogle || !online) {
      const expiration = window.setTimeout(() => expireSession(authorization), Math.max(0, authorization.expires - Date.now() - 5000))
      return () => window.clearTimeout(expiration)
    }
    let active = true
    async function renew() {
      try {
        const updated = await hostedGoogleSession(true)
        if (active) setSession(current => current === authorization ? updated : current)
      } catch (error) {
        if (!active) return
        if (isFreshSession(authorization)) {
          timer = window.setTimeout(renew, Math.min(15000, authorization.expires - Date.now() - 5000))
        } else {
          expireSession(authorization)
          report(errorText(error), true)
        }
      }
    }
    let timer = window.setTimeout(renew, Math.max(0, authorization.expires - Date.now() - 60000))
    return () => { active = false; window.clearTimeout(timer) }
  }, [session, online])
  useEffect(() => {
    if (!import.meta.env.PROD || !('serviceWorker' in navigator)) return
    let mounted = true
    navigator.serviceWorker.register(import.meta.env.BASE_URL + 'sw.js').then(registration => {
      if (mounted && registration.waiting && navigator.serviceWorker.controller) setUpdate(registration.waiting)
      registration.addEventListener('updatefound', () => {
        const worker = registration.installing
        worker?.addEventListener('statechange', () => {
          if (mounted && worker.state === 'installed' && navigator.serviceWorker.controller) setUpdate(worker)
        })
      })
    }).catch(() => { /* Hosting can still work without installation support. */ })
    return () => { mounted = false }
  }, [])
  useEffect(() => {
    if (!repository || !workbook || !online || !permission) return
    let alive = true
    const refresh = () => {
      if (lock.current || document.visibilityState !== 'visible') return
      const snapshot = generation.current
      repository.open(workbook).then(data => {
        if (alive && !lock.current && snapshot === generation.current) setTracker(data)
      }).catch(error => {
        if (alive && snapshot === generation.current && error instanceof TrackerPrivacyError) {
          setPermission(false); setTracker(emptyTracker); setMessage({ value: error.message, error: true })
        }
      })
    }
    const id = window.setInterval(refresh, 60000)
    window.addEventListener('focus', refresh)
    return () => { alive = false; window.clearInterval(id); window.removeEventListener('focus', refresh) }
  }, [repository, workbook, online, permission])
  function setReviewDate(value: string) { if (dateValid(value)) { setReviewRange(undefined); setDate(value); setStart(weekStart(value)) } }
  function selectWeek(value: string) { setReviewRange(undefined); setStart(value); setDate(value === weekStart(todayAt()) ? todayAt() : value) }
  function leaveDraft() { return !dirty || window.confirm('Discard the unsaved revision draft?') }
  function resetDraft() {
    setDraft(undefined)
    setDirty(false)
    attempt.current = ''
    progressAttempt.current = ''
    progressBase.current = undefined
    assessmentBase.current = undefined
  }
  useEffect(() => {
    function restorePage() {
      const destination = pageFromUrl()
      if (destination === page) return
      if (lock.current || (dirty && !window.confirm('Discard the unsaved revision draft?'))) {
        history.pushState(null, '', pageUrl(page))
        return
      }
      resetDraft()
      setSelected(undefined)
      setPage(destination)
      setMessage(undefined)
      setMobileNav(false)
    }
    window.addEventListener('popstate', restorePage)
    return () => window.removeEventListener('popstate', restorePage)
  }, [page, dirty])

  function go(destination: Destination) {
    if (destination === page) { setMobileNav(false); return }
    if (busy || !leaveDraft()) return
    resetDraft()
    setSelected(undefined)
    history.pushState(null, '', pageUrl(destination))
    setPage(destination)
    setMessage(undefined)
    setMobileNav(false)
    window.scrollTo(0, 0)
  }
  function open(revision: Revision) {
    if (busy || !leaveDraft()) return
    resetDraft()
    setSelected(revision.id)
    if (page !== 'Quick Revision') history.pushState(null, '', pageUrl('Quick Revision'))
    setPage('Quick Revision')
    setMessage(undefined)
    window.scrollTo(0, 0)
  }
  function change(value: SetStateAction<Draft>) {
    progressBase.current ??= progress?.version ?? ''
    if (completed && revision) assessmentBase.current ??= tracker.assessmentVersions?.[revision.id] ?? ''
    progressAttempt.current = ''
    setDraft(current => typeof value === 'function' ? value(current ?? draft) : value)
    setDirty(true)
    attempt.current ||= crypto.randomUUID()
    if (revision) setSelected(revision.id)
  }
  async function openWorkbook(repo: SheetsRepository, id: string) {
    const data = await repo.open(id)
    if (workbook && workbook !== id) {
      resetDraft()
      setSelected(undefined)
      selectWeek(weekStart(todayAt()))
      history.replaceState(null, '', pageUrl('Overview'))
      setPage('Overview')
    }
    setWorkbook(id)
    setPermission(true)
    setTracker(data)
    setChoices([])
    setNeedsCreate(false)
  }
  async function find(repo: SheetsRepository) {
    const files = await repo.discover()
    const existing = files.find(file => file.id === workbook)
    if (existing || files.length === 1) await openWorkbook(repo, (existing ?? files[0]).id)
    else { setWorkbook(''); setTracker(emptyTracker); setSelected(undefined); setChoices(files); setNeedsCreate(!files.length) }
  }
  async function openGoogleSession(authorization: Session) {
    setPermission(false)
    setSession(authorization)
    const repo = new SheetsRepository(authorization, () => expireSession(authorization))
    await find(repo)
  }
  useEffect(() => {
    if (!hostedGoogle || !online || session) return
    let active = true
    setRestoring(true)
    void Promise.resolve().then(async () => {
      if (!active) return
      const callbackError = readHostedGoogleResult()
      try {
        const authorization = await hostedGoogleSession()
        if (!active) return
        if (authorization) await run(() => openGoogleSession(authorization))
        else if (callbackError) report(callbackError, true)
      } catch (error) {
        if (active) report(errorText(error), true)
      } finally {
        if (active) setRestoring(false)
      }
    })
    return () => { active = false }
  }, [online])
  useEffect(() => {
    if (hostedGoogle || !clientId || !canRestoreGoogleSession()) return
    let active = true
    void (async () => {
      try {
        const authorization = await restoreGoogleSession()
        if (!authorization || !active) return
        setSession(authorization)
        if (navigator.onLine) {
          const repo = new SheetsRepository(authorization, () => expireSession(authorization))
          await run(() => find(repo))
        }
      } finally {
        if (active) setRestoring(false)
      }
    })()
    return () => { active = false }
  }, [])

  function connect() {
    if (hostedGoogle) {
      void run(async () => {
        const authorization = await hostedGoogleSession(true)
        if (authorization) await openGoogleSession(authorization)
        else if (leaveDraft()) location.assign(googleStartUrl)
      })
      return
    }
    if (!clientId) return
    void run(async () => {
      if (!identityReady) {
        await loadIdentity()
        setIdentityReady(true)
        report('Google sign-in is ready. Select Connect Google to continue.')
        return
      }
      const authorization = await authorize(clientId)
      await Promise.all([rememberGoogleSession(authorization), openGoogleSession(authorization)])
    })
  }
  function sync() {
    if (!repository) { connect(); return }
    void run(async () => {
      if (workbook) {
        setPermission(false)
        setTracker(await repository.open(workbook))
        setPermission(true)
      }
      else await find(repository)
      report('Synced with Google Sheets.')
    })
  }
  function disconnect() {
    if (!leaveDraft()) return
    void run(async () => {
      if (hostedGoogle) await disconnectHostedGoogle()
      else forgetGoogleSession()
      setWorkbook(''); setTracker(emptyTracker); setReviewRange(undefined); setSession(undefined); setChoices([]); setNeedsCreate(false)
      history.replaceState(null, '', pageUrl('Overview'))
      resetDraft(); setSelected(undefined); setPage('Overview'); setMessage(undefined)
    })
  }
  function changeTimer(action: 'toggle' | 'stop' | 'reset' | RevisionStage) {
    if (!revision || completed || !repository || !canSave) return
    const now = Date.now()
    const active = Boolean(timer && timer.startedAt !== null)
    const stageTimes = timerStageTimes(timer, now)
    const next: RevisionTimer = {
      elapsedMs: timer ? timerElapsed(timer, now) : 0,
      startedAt: active ? now : null,
      stage: { active: timer?.stage?.active ?? 'recall', times: stageTimes },
    }
    if (action === 'reset') {
      if (!window.confirm('Reset the timer and all stage times for this attempt?')) return
      next.elapsedMs = 0
      next.startedAt = null
      next.stage = undefined
    } else if (action === 'stop') {
      next.startedAt = null
      next.stopped = true
    } else if (action === 'toggle') {
      next.startedAt = active ? null : now
    } else {
      if (!timer || timer.stopped || timer.stage?.active === action) return
      next.stage = { active: action, times: stageTimes }
    }
    void run(async () => {
      const data = await repository.saveTimer(workbook, revision.id, next, timer?.version ?? '', crypto.randomUUID())
      setTracker(data)
      setSelected(revision.id)
    })
  }
  function saveProgress() {
    if (!revision || completed || !repository || !canSave) return
    const version = progressAttempt.current ||= crypto.randomUUID()
    const base = progressBase.current ?? progress?.version ?? ''
    void run(async () => {
      const data = await repository.saveProgress(workbook, revision.id, draft, version, base)
      setTracker(data)
      setSelected(revision.id)
      resetDraft()
      report('Progress saved to your Google Sheet.')
    })
  }
  async function save(next: boolean) {
    if (!revision || !repository || !canSave || completed) return false
    const now = Date.now()
    const minutes = draft.minutes ?? (timer ? timerMinutes(timer, now) : null)
    const invalid = validateDraft({ ...draft, minutes }, revision, tracker)
    if (invalid) { report(invalid, true); window.scrollTo(0, 0); return false }
    if (draft.actualDate < revision.slot && !eligible(tracker, draft.actualDate).some(r => r.id === revision.id)) {
      report('Pull forward only the next eligible revision when there is time in the daily budget.', true)
      window.scrollTo(0, 0)
      return false
    }
    const completion: Completion = {
      id: revision.id, attempt: attempt.current || crypto.randomUUID(),
      predicted: draft.predicted!, minutes: minutes!, actualDate: draft.actualDate,
      checks: draft.checks, followups: draft.followups, peeked: draft.peeked,
      notes: draft.notes, recallNotes: draft.recallNotes, partial: draft.partial?.length ? draft.partial : undefined,
      codingResult: draft.codingResult,
      revisionTiming: timer?.stage ? { elapsedMs: timerElapsed(timer, now), stages: timerStageTimes(timer, now) } : undefined,
    }
    attempt.current = completion.attempt
    return run(async () => {
      const data = await repository.save(workbook, completion, revision.slot, progressBase.current ?? progress?.version ?? '', draft.review?.notes, timer?.version)
      setTracker(data)
      resetDraft()
      const following = eligible(data, todayAt())[0]
      setSelected(next && following ? following.id : revision.id)
      report(next && !following ? 'Revision saved. No pending revision is eligible for today.' : 'Revision saved to your Google Sheet.')
      window.scrollTo(0, 0)
    })
  }
  const marksChanged = completed && (draft.checks.some((mark, index) => mark !== completed.checks[index]) ||
    draft.followups.some((mark, index) => mark !== completed.followups[index]) ||
    (draft.partial ?? []).join(',') !== (completed.partial ?? []).join(',') || draft.codingResult !== completed.codingResult)
  const detailsChanged = completed && (draft.predicted !== completed.predicted || draft.minutes !== completed.minutes ||
    draft.actualDate !== completed.actualDate || draft.notes !== completed.notes || draft.peeked !== completed.peeked ||
    JSON.stringify(draft.recallNotes ?? null) !== JSON.stringify(completed.recallNotes ?? null))
  function saveReview() {
    if (!revision || !completed || !repository || !canSave || (!draft.review && !marksChanged && !detailsChanged)) return
    const assessment = marksChanged ? {
      baseVersion: assessmentBase.current ?? tracker.assessmentVersions?.[revision.id] ?? '',
      marks: { checks: draft.checks, followups: draft.followups, partial: draft.partial, codingResult: draft.codingResult },
    } : undefined
    const details = detailsChanged ? {
      baseVersion: tracker.detailVersions?.[revision.id] ?? '',
      value: { predicted: draft.predicted!, minutes: draft.minutes!, actualDate: draft.actualDate,
        notes: draft.notes, peeked: draft.peeked, recallNotes: draft.recallNotes },
    } : undefined
    const version = progressAttempt.current ||= crypto.randomUUID()
    void run(async () => {
      const data = await repository.saveRevisionEdit(workbook, revision.id, { assessment, review: draft.review, details }, version)
      setTracker(data)
      resetDraft()
      report(marksChanged || detailsChanged ? 'Revision updates saved to your Google Sheet.' : 'Review notes saved to your Google Sheet.')
    })
  }
  function register(registration: Registration, id: string) {
    return run(async () => {
      if (!repository || !canSave) return
      setTracker(await repository.register(workbook, registration, id))
      report('Problem registered in your Google Sheet.')
    })
  }
  const privateUrl = workbook && session && permission ? sheetUrl(workbook) : undefined
  const connectCard = restoring && online ? <div className="connect-card panel" role="status">
    <span className="connect-icon"><SheetsMark size={24} /></span>
    <div className="connect-copy"><h2>Reconnecting to Google Sheets</h2><p>Opening your private tracker.</p></div>
  </div> : !canSave && online && (!workbook || !session || !permission) ? <div className="connect-card panel">
    <span className="connect-icon"><SheetsMark size={24} /></span>
    <div className="connect-copy"><h2>{needsCreate && repository ? 'Create your private tracker' : choices.length && repository ? 'Choose your tracker' : workbook ? 'Reconnect to Google Sheets' : 'Connect your private tracker'}</h2>
      <p>{needsCreate && repository ? 'Your revision data will be stored in a new private spreadsheet.' : googleConfigured ? 'Use your Google account to sync revisions across devices.' : 'Configure a Google OAuth client to connect and sync your tracker.'}</p></div>
    {choices.length > 0 && repository ? <div className="choice-buttons">{choices.map((file, i) => <button key={file.id} className="button secondary" disabled={busy} onClick={() => {
      if (leaveDraft()) void run(() => openWorkbook(repository, file.id))
    }}>{file.name} {i + 1}</button>)}</div>
      : needsCreate && repository ? <button className="button primary" disabled={busy} onClick={() => void run(async () => {
        const id = await repository.create()
        await openWorkbook(repository, id)
        report('Private tracker created. Import your approved plan in Weekly Planning.')
      })}>Create tracker <ArrowRight size={16} /></button>
        : <button className="button primary" disabled={busy} onClick={() => repository ? sync() : googleConfigured ? connect() : go('Settings')}>{repository ? 'Retry connection' : googleConfigured ? 'Connect Google' : 'Connection settings'} <ArrowRight size={16} /></button>}
  </div> : undefined

  return <div className={'app-layout' + (collapsed ? ' sidebar-small' : '')}>
    <a href="#content" className="skip-link">Skip to content</a>
    <header className="topbar">
      <div className="topbar-leading">
        <button className="icon-button mobile-toggle" aria-label={mobileNav ? 'Close menu' : 'Open menu'} aria-expanded={mobileNav} aria-controls="workspace-sidebar" onClick={() => setMobileNav(!mobileNav)}>{mobileNav ? <X size={20} /> : <Menu size={20} />}</button>
        <button className="brand" onClick={() => go('Overview')} title="Overview"><LeetCodeMark /><strong>LeetCode Workspace</strong></button>
        <button className="icon-button collapse-toggle" aria-label={collapsed ? 'Expand sidebar' : 'Collapse sidebar'} aria-expanded={!collapsed} aria-controls="workspace-sidebar" onClick={() => setCollapsed(!collapsed)}>{collapsed ? <PanelLeftOpen size={18} /> : <PanelLeftClose size={18} />}</button>
      </div>
      <div className="top-actions">
        <span className={'sync-state' + (canSave ? ' connected' : '')}><SheetsMark />{!online ? 'Offline' : canSave ? 'Google Sheets' : restoring ? 'Reconnecting' : 'Disconnected'}</span>
        <button className="icon-button" aria-label="Sync Google Sheets" disabled={busy || restoring || !online || (!repository && !googleConfigured)} onClick={sync}><RefreshCw size={17} /></button>
      </div>
    </header>
    {mobileNav && <button className="mobile-scrim" aria-label="Close navigation" onClick={() => setMobileNav(false)} />}
    <aside id="workspace-sidebar" className={'sidebar' + (mobileNav ? ' mobile-open' : '')}>
      <nav className="sidebar-nav" aria-label="Workspace">
        {navigation.map(({ label, icon: Icon }) => <a key={label} href={pageUrl(label).href} className={page === label ? 'nav-active' : ''} title={label} aria-current={page === label ? 'page' : undefined}
          onClick={event => {
            if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return
            event.preventDefault()
            go(label)
          }}><Icon size={18} /><span>{label}</span></a>)}
      </nav>
      <div className="sidebar-footer">
        <button className="footer-theme" onClick={() => go('Settings')} title="Appearance"><span className="footer-theme-icon">{theme === 'night' ? <Moon size={17} /> : theme === 'day' ? <Sun size={17} /> : <Monitor size={17} />}</span><span><strong>Appearance</strong><small>{theme[0].toUpperCase() + theme.slice(1)} theme</small></span><ChevronDown size={14} /></button>
      </div>
    </aside>
    <div className="main-area">
      <main id="content" className="main-content" tabIndex={-1}>
        {!online && <Notice kind="error">Offline. Only data already loaded is visible. Revision drafts stay in this tab until saved.</Notice>}
        {message && <div className="banner"><Notice kind={message.error ? 'error' : 'success'}>{message.value}</Notice><button className="icon-button dismiss" aria-label="Dismiss message" onClick={() => setMessage(undefined)}><X size={16} /></button></div>}
        {update && <Notice>App update available. <button className="button secondary compact" onClick={() => {
          if (!leaveDraft()) return
          navigator.serviceWorker.addEventListener('controllerchange', () => location.reload(), { once: true })
          update.postMessage('activate')
        }}>Reload to update</button></Notice>}
        {busy && !workbook && <div className="skeleton" role="status" aria-label="Connecting to Google Sheets" />}
        {page !== 'Overview' && page !== 'Settings' && connectCard}
        {page === 'Overview' && <Dashboard tracker={tracker} start={start} selectWeek={selectWeek} date={date} selectDate={setReviewDate} range={reviewRange} selectRange={setReviewRange} open={open}
          recall={() => go('Quick Revision')} add={() => go('New Problems')} plan={() => go('Weekly Planning')} activity={() => go('Daily Activity')} connect={connectCard} />}
        {page === 'Today’s Revisions' && <>
          <div className="page-heading"><h1>Today’s Revisions</h1><button className="button primary" onClick={() => go('Quick Revision')}>Start revision <ArrowRight size={16} /></button></div>
          <DayPanel tracker={tracker} date={date} selectDate={setReviewDate} range={reviewRange} selectRange={setReviewRange} open={open} add={() => go('New Problems')} />
        </>}
        {page === 'Quick Revision' && (revision ? <Recall key={revision.id} revision={revision} completion={completed} review={tracker.reviews[revision.id]} draft={draft} change={change} save={save} saveProgress={saveProgress} saveReview={saveReview} marksChanged={Boolean(marksChanged || detailsChanged)} timer={timer} changeTimer={changeTimer}
          busy={busy} canSave={canSave} index={queue.findIndex(r => r.id === revision.id)} total={queue.length} back={() => go('Today’s Revisions')} />
          : <><div className="page-heading"><div><h1>Quick Revision</h1><p>Practice one problem at a time.</p></div></div><Section title="Revision queue"><Empty title="No revision is eligible right now" detail="View your schedule or review an approved plan." action={<button className="button secondary" onClick={() => go('Weekly Planning')}>Weekly planning</button>} /></Section></>)}
        {page === 'New Problems' && <NewProblems tracker={tracker} register={register} busy={busy} canSave={canSave} report={m => report(m, true)} />}
        {page === 'Daily Activity' && <DailyActivity tracker={tracker} open={open} />}
        {page === 'Performance Analytics' && <Analytics tracker={tracker} />}
        {page === 'Revision History' && <History tracker={tracker} open={open} />}
        {page === 'Weekly Planning' && <Planning tracker={tracker} busy={busy} canSave={canSave} openSheet={privateUrl} report={report}
          savePlan={input => run(async () => {
            if (!repository) return
            const data = await repository.importPlan(workbook, input)
            setTracker(data); selectWeek(data.weeks.at(-1)!.start); report('Approved week imported.')
          })} drill={week => void run(async () => {
            if (!repository) return
            setTracker(await repository.finishDrill(workbook, week)); report('Checkpoint drill completed.')
          })} />}
        {page === 'Settings' && <>
          <div className="page-heading"><h1>Settings</h1></div>
          <div className="two-col settings-grid">
            <Section title="Appearance" icon={<Palette size={20} />}>
              <fieldset className="theme-picker" aria-label="Appearance">
                {([{ value: 'day', Icon: Sun }, { value: 'night', Icon: Moon }, { value: 'system', Icon: Monitor }] as const).map(({ value, Icon }) =>
                  <label key={value}><input type="radio" name="theme" checked={theme === value} onChange={() => setTheme(value)} />
                    <span className="theme-choice"><i className="theme-thumbnail" data-preview={value} aria-hidden="true"><b /><b /><b /></i><span><Icon size={17} />{value}</span></span>
                  </label>)}
              </fieldset>
              <p className="helper">System follows your device’s appearance.</p>
            </Section>
            <Section title="Google Sheets" icon={<SheetsMark />}>
              {connectCard ?? <>
                <dl className="connection-details">
                  <div><dt>Connection</dt><dd><span className={'pill' + (canSave ? ' positive' : '')}>
                    {canSave ? 'Connected' : online ? 'Disconnected' : 'Offline'}
                  </span></dd></div>
                  <div><dt>Calendar time zone</dt><dd>Pacific time</dd></div>
                </dl>
                <div className="form-actions inline">
                  {privateUrl && <a className="button secondary" href={privateUrl} target="_blank" rel="noreferrer"><SheetsMark /> Open Google Sheet <ExternalLink size={14} /></a>}
                  <button className="button secondary" disabled={busy || !online} onClick={sync}><Cloud size={17} /> Sync now</button>
                  <button className="button secondary" disabled={busy} onClick={disconnect}><LogOut size={16} /> Disconnect</button>
                </div>
              </>}
              {!googleConfigured && <p className="helper">Set the repository’s VITE_GOOGLE_CLIENT_ID and configure the published origin in Google Cloud. See the OAuth instructions in the repository.</p>}
            </Section>
          </div>
          <Section title="Problem catalog" icon={<Database size={20} />} detail="Import verified public problem metadata as a JSON array. This replaces the private catalog extension.">
            <DataTable label="Example catalog entry" columns={['Number', 'Name', 'Difficulty', 'Official slug']}>
              <tr><th scope="row">739</th><td>Daily Temperatures</td><td>Medium</td><td><code>daily-temperatures</code></td></tr>
            </DataTable>
            <label className={'file-control ' + (!canSave ? 'disabled' : '')}><FileSpreadsheet size={17} /> Import catalog
              <input type="file" accept=".json,application/json" disabled={!canSave || busy} onChange={event => void run(async () => {
                const data = await readFile(event)
                if (data === undefined || !repository) return
                if (!window.confirm('Replace the private catalog extension with this verified file?')) return
                setTracker(await repository.saveCatalog(workbook, parseCatalog(data))); report('Catalog updated.')
              })} />
            </label>
          </Section>
        </>}
      </main>
    </div>
  </div>
}

createRoot(document.getElementById('root')!).render(<StrictMode><App /></StrictMode>)

