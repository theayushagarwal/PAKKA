import type { List } from './api'

type Exportable = Pick<List, 'title' | 'note' | 'slots' | 'entries'>
const split = (l: Exportable) => ({ yes: l.entries.filter((e) => e.status === 'confirmed'), wait: l.entries.filter((e) => e.status === 'waiting') })

/** WhatsApp turns *text* into bold, so stars inside a title or name are removed. */
const plain = (s: string) => s.replace(/[*_~`]/g, '')

export function toText(l: Exportable, link?: string) {
  const { yes, wait } = split(l)
  return [
    `*${plain(l.title)}*`, ...(l.note ? [plain(l.note)] : []), '',
    ...(yes.length ? yes.map((e, i) => `${i + 1}. ${plain(e.name)}`) : ['No names yet']),
    ...(wait.length ? ['', '*Waitlist*', ...wait.map((e, i) => `${i + 1}. ${plain(e.name)}`)] : []),
    ...(link ? ['', `Join here: ${link}`] : []),
  ].join('\n')
}

/** Excel runs cells that start with = + - or @ as formulas, so those get a leading quote. */
const cell = (s: string) => { const t = /^[=+\-@\t\r]/.test(s) ? `'${s}` : s; return /[",\r\n]/.test(t) ? `"${t.replaceAll('"', '""')}"` : t }

export function toCsv(l: Exportable) {
  const { yes, wait } = split(l)
  const rows = [['Number', 'Name', 'Status', 'Joined'],
    ...yes.map((e, i) => [String(i + 1), e.name, 'Confirmed', e.joinedAt]),
    ...wait.map((e, i) => [String(i + 1), e.name, 'Waitlist', e.joinedAt])]
  // The first character tells Excel the file is UTF-8, so Hindi names survive.
  return '\uFEFF' + rows.map((r) => r.map(cell).join(',')).join('\r\n')
}

const safe = (s: string) => s.replace(/[&<>"']/g, (x) => `&#${x.charCodeAt(0)};`)

export function toHtml(l: Exportable) {
  const { yes, wait } = split(l)
  const items = (e: typeof yes) => `<ol>${e.map((x) => `<li>${safe(x.name)}</li>`).join('')}</ol>`
  return `<!DOCTYPE html><html><head><meta charset="utf-8"><title>${safe(l.title)}</title><style>
@page{margin:18mm}body{font:13pt sans-serif;color:#1B2430}h1{font-size:20pt;margin:0 0 4pt}h2{font-size:14pt;margin:18pt 0 4pt}p{margin:0 0 8pt;white-space:pre-wrap}
ol{padding-left:42pt;margin:0}li{padding:5pt 0;border-bottom:1px solid #C9D3E0;break-inside:avoid}</style></head><body>
<h1>${safe(l.title)}</h1>${l.note ? `<p>${safe(l.note)}</p>` : ''}<p>${yes.length}${l.slots ? ` of ${l.slots}` : ''} confirmed${wait.length ? `, ${wait.length} waiting` : ''}</p>
${yes.length ? items(yes) : '<p>No names yet</p>'}${wait.length ? `<h2>Waitlist</h2>${items(wait)}` : ''}</body></html>`
}

export const fileName = (title: string) => ([...title.normalize('NFKC').replace(/[^\p{L}\p{M}\p{N}]+/gu, '-').replace(/^-+|-+$/g, '')].slice(0, 40).join('') || 'list').toLowerCase()

/** Accepts a full link, an app link or just the code. */
export const codeFrom = (text: string) => text.match(/(?:\/l\/|^\s*)([0-9a-f]{20})(?![0-9a-f])/i)?.[1].toLowerCase() ?? null
