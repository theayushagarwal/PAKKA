import { expect, test } from 'vitest'
import { codeFrom, fileName, toCsv, toHtml, toText } from '../src/lib/export'

const e = (name: string, status: 'confirmed' | 'waiting' = 'confirmed') => ({ id: name, name, status, mine: false, joinedAt: '2026-12-26T10:00:00Z' })
const list = { title: 'Goa *trip*', note: 'Bring ID', slots: 2, entries: [e('Asha'), e('रवि'), e('Kiran', 'waiting')] }

test('WhatsApp text is numbered, with the waitlist apart', () => {
  expect(toText(list, 'https://x/l/1')).toBe('*Goa trip*\nBring ID\n\n1. Asha\n2. रवि\n\n*Waitlist*\n1. Kiran\n\nJoin here: https://x/l/1')
})
test('CSV keeps Hindi names, quotes commas and never runs a formula', () => {
  const csv = toCsv({ ...list, entries: [e('Rao, Asha "Ash"'), e('=HYPERLINK("http://evil")'), e('रवि')] })
  expect(csv.startsWith('\uFEFF')).toBe(true)
  expect(csv).toContain('"Rao, Asha ""Ash"""'); expect(csv).toContain(`"'=HYPERLINK(`); expect(csv).toContain('रवि')
})
test('PDF page shows names as text, never as code', () => {
  const html = toHtml({ ...list, entries: [e('<img src=x onerror=alert(1)>')] })
  expect(html).not.toContain('<img'); expect(html).toContain('&#60;img')
})
test('links and file names', () => {
  const code = '0123456789abcdef0123'
  for (const t of [`https://pakka.app/l/${code}`, `Goa\nAdd your name here: https://pakka.app/l/${code}`, `pakka://l/${code}?x=1`, ` ${code} `]) expect(codeFrom(t)).toBe(code)
  for (const t of ['', 'hello', 'https://pakka.app/', `https://pakka.app/l/${code}ff`]) expect(codeFrom(t)).toBeNull()
  expect(fileName('Goa trip / bus 2')).toBe('goa-trip-bus-2'); expect(fileName('???')).toBe('list')
})

test('every way to start a formula is made harmless', () => {
  const l = { title: 'T', note: '', slots: null, entries: ['=1', '+1', '-1', '@x'].map((name, i) => ({ id: String(i), name, status: 'confirmed' as const, mine: false, joinedAt: 'x' })) }
  for (const line of toCsv(l).split('\r\n').slice(1)) expect(line).toMatch(/^\d,'/)
})

test('an empty list and a title with code in it still export', () => {
  const l = { title: '<b>&"\'</b>', note: '<script>', slots: 5, entries: [] }
  expect(toHtml(l)).toContain('No names yet'); expect(toHtml(l)).not.toMatch(/<b>|<script>/)
  expect(toText(l)).toContain('No names yet')
})
