import type { Page, Route } from '@playwright/test'
import { SCOPE } from '../src/google'
type Row = (string | number | boolean)[]
type Cell = { userEnteredValue: Record<string, string | number | boolean> }
type Update = { start: { sheetId: number; rowIndex: number; columnIndex: number }; rows: { values: Cell[] }[] }
type Operation = {
  addSheet?: { properties: { sheetId: number; title: string } }
  updateSheetProperties?: { properties: { sheetId: number; title?: string } }
  updateCells?: Update
  appendCells?: { sheetId: number; rows: { values: Cell[] }[] }
}
type Table = { properties: { sheetId: number; title: string }; rows: Row[] }
export const monday = '2028-06-12'
export const testPlan = {
  start: monday,
  revisions: [{ number: 1, date: monday }, { number: 20, date: monday }, { number: 21, date: '2028-06-18', mock: true }],
}
const privateFile = { id: 'fake-sheet', name: 'Mock tracker', shared: false, ownedByMe: true,
  mimeType: 'application/vnd.google-apps.spreadsheet', appProperties: { modernSlateTracker: '1' } }

export class FakeGoogle {
  created = false
  authorizations = 0
  expired = false
  quota = false
  denyPrivacy = false
  lostAppendResponse = false
  appends = 0
  tables: Table[] = [{ properties: { sheetId: 0, title: 'Sheet1' }, rows: [] }]
  async install(page: Page) {
    await page.exposeFunction('fixtureAuthorized', () => { this.authorizations += 1 })
    await page.route('https://accounts.google.com/gsi/client', route => route.fulfill({
      contentType: 'application/javascript',
      body: 'window.google = {accounts:{oauth2:{initTokenClient: (o) => ({ requestAccessToken: async () => { await window.fixtureAuthorized(); o.callback({ access_token: "fixture-token", expires_in: 3600, scope: ' + JSON.stringify(SCOPE) + ' }); } }) }}}',
    }))
    await page.route(url => ['www.googleapis.com', 'sheets.googleapis.com'].includes(url.hostname), route => this.handle(route))
  }
  async handle(route: Route) {
    const request = route.request()
    const url = new URL(request.url())
    const pathname = decodeURIComponent(url.pathname)
    if (request.headers().authorization !== 'Bearer fixture-token') return route.fulfill({ status: 401, json: {} })
    if (this.expired) { this.expired = false; return route.fulfill({ status: 401, json: {} }) }
    if (this.quota) { this.quota = false; return route.fulfill({ status: 429, json: {} }) }
    if (pathname.endsWith('/drive/v3/files')) {
      if (request.method() === 'POST') { this.created = true; return route.fulfill({ json: privateFile }) }
      return route.fulfill({ json: { files: this.created ? [privateFile] : [] } })
    }
    if (pathname.includes('/drive/v3/files/')) return route.fulfill({ json: { ...privateFile, shared: this.denyPrivacy } })
    if (pathname.endsWith('values:batchGet')) {
      const valueRanges = url.searchParams.getAll('ranges').map(range => {
        const [, title, start] = /^'([^']+)'!A(\d+)/.exec(range) ?? []
        const rows = this.tables.find(t => t.properties.title === title)?.rows ?? []
        return { values: rows.slice(Number(start) - 1, title === '_Config' ? 1 : undefined) }
      })
      return route.fulfill({ json: { valueRanges } })
    }
    if (pathname.endsWith(':append')) {
      const [, title] = /'([^']+)'!/.exec(pathname) ?? []
      this.tables.find(t => t.properties.title === title)?.rows.push(...request.postDataJSON().values)
      this.appends++
      if (this.lostAppendResponse) { this.lostAppendResponse = false; return route.abort() }
      return route.fulfill({ json: { updates: {} } })
    }
    if (pathname.endsWith(':batchUpdate')) {
      const body = request.postDataJSON() as { requests: Operation[] }
      for (const op of body.requests) {
        if (op.addSheet) this.tables.push({ properties: op.addSheet.properties, rows: [] })
        if (op.updateSheetProperties?.properties.title) {
          const props = op.updateSheetProperties.properties
          const tab = this.tables.find(t => t.properties.sheetId === props.sheetId)!
          tab.properties.title = props.title!
        }
        if (op.updateCells) {
          const { start, rows } = op.updateCells
          const tab = this.tables.find(t => t.properties.sheetId === start.sheetId)!
          rows.forEach((row, i) => {
            const index = start.rowIndex + i
            tab.rows[index] ??= []
            row.values.forEach((value, j) => { tab.rows[index][start.columnIndex + j] = Object.values(value.userEnteredValue)[0] })
          })
        }
        if (op.appendCells) {
          const { sheetId, rows } = op.appendCells
          const tab = this.tables.find(table => table.properties.sheetId === sheetId)!
          tab.rows.push(...rows.map(row => row.values.map(value => Object.values(value.userEnteredValue)[0])))
        }
      }
      return route.fulfill({ json: {} })
    }
    return route.fulfill({ json: { sheets: this.tables.map(({ properties }) => ({ properties })) } })
  }
}
