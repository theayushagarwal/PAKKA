import { randomBytes, randomUUID } from 'node:crypto'
import { mkdtempSync, readFileSync } from 'node:fs'
import { rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import type postgres from 'postgres'
import { afterAll, beforeAll, expect, test } from 'vitest'
import { startPostgres } from '../scripts/pg.ts'

let db: Awaited<ReturnType<typeof startPostgres>>
const dir = mkdtempSync(join(tmpdir(), 'pakka-'))
beforeAll(async () => { db = await startPostgres(dir, 5435) })
afterAll(async () => {
  await db?.sql.end(); await db?.pg.stop()
  // Windows can hold on to the files briefly. A leftover temp folder is harmless.
  for (let i = 0; i < 20; i++) try { return await rm(dir, { recursive: true, force: true }) } catch { await new Promise((r) => setTimeout(r, 250)) }
})

type Entry = { id: string; name: string; status: string; mine: boolean }
type List = { code: string; title: string; slots: number | null; owner: boolean; closed: boolean; entries: Entry[] }
const phone = () => randomBytes(32).toString('hex')

/** Calls a function exactly as the app does: with the public "anon" role. */
async function call<T = List>(fn: string, ...args: unknown[]): Promise<T> {
  return db.sql.begin(async (tx) => {
    await tx`set local role anon`
    const marks = args.map((_, i) => `$${i + 1}`).join(',')
    return (await tx.unsafe(`select ${fn}(${marks}) as r`, args as postgres.ParameterOrJSON<never>[]))[0].r
  }) as Promise<T>
}
/** The same, but logged in, with the login details Supabase passes to the database. */
async function as<T = List>(account: string, fn: string, args: unknown[], provider = 'google'): Promise<T> {
  return db.sql.begin(async (tx) => {
    await tx`set local role authenticated`
    await tx`select set_config('request.jwt.claims', ${JSON.stringify({ sub: account, app_metadata: { provider } })}, true)`
    return (await tx.unsafe(`select ${fn}(${args.map((_, i) => `$${i + 1}`).join(',')}) as r`, args as postgres.ParameterOrJSON<never>[]))[0].r
  }) as Promise<T>
}
const code = (p: Promise<unknown>) => p.then(() => 'ok', (e) => e.hint ?? e.code)
const names = (l: List, status: string) => l.entries.filter((e) => e.status === status).map((e) => e.name)
const make = async (slots: number | null) => { const owner = phone(); return { ...(await call('create_list', owner, 'Trip', '', slots)), owner } }

test('200 people join 30 places at once: nobody is lost and it never overfills', async () => {
  const l = await make(30)
  await Promise.all(Array.from({ length: 200 }, (_, i) => call('join_list', phone(), l.code, `Person ${i}`)))
  const now = await call('get_list', l.owner, l.code)
  expect(names(now, 'confirmed')).toHaveLength(30)
  expect(names(now, 'waiting')).toHaveLength(170)
  expect(new Set(now.entries.map((e) => e.name)).size).toBe(200)
})

test('tapping Join 25 times at once makes one entry', async () => {
  const l = await make(null), me = phone()
  await Promise.all(Array.from({ length: 25 }, () => call('join_list', me, l.code, 'Asha')))
  expect((await call('get_list', me, l.code)).entries).toMatchObject([{ name: 'Asha', mine: true }])
})

test('the same name cannot be added twice, whatever the spaces or capitals', async () => {
  const l = await make(null)
  await call('join_list', phone(), l.code, 'Asha Rao')
  for (const n of ['asha rao', '  Asha   Rao ', 'Asha\u200b Rao']) expect(await code(call('join_list', phone(), l.code, n))).toBe('name_taken')
  const same = await Promise.all(Array.from({ length: 20 }, () => code(call('join_list', phone(), l.code, 'Ravi'))))
  expect(same.filter((r) => r === 'ok')).toHaveLength(1)
})

test('a free place goes to whoever waited longest', async () => {
  const l = await make(2), [a, b, c, d] = [phone(), phone(), phone(), phone()]
  for (const [p, n] of [[a, 'A'], [b, 'B'], [c, 'C'], [d, 'D']]) await call('join_list', p, l.code, n)
  await call('leave_list', a, l.code)
  let now = await call('get_list', c, l.code)
  expect(names(now, 'confirmed')).toEqual(['B', 'C'])
  expect(names(now, 'waiting')).toEqual(['D'])
  // Coming back means joining the end of the line.
  now = await call('join_list', a, l.code, 'A')
  expect(names(now, 'waiting')).toEqual(['D', 'A'])
})

test('joining and leaving together never overfills or leaves a place empty', async () => {
  const l = await make(10), first = Array.from({ length: 30 }, phone)
  for (const [i, p] of first.entries()) await call('join_list', p, l.code, `First ${i}`)
  await Promise.all([
    ...first.slice(0, 15).map((p) => call('leave_list', p, l.code)),
    ...Array.from({ length: 40 }, (_, i) => call('join_list', phone(), l.code, `Second ${i}`)),
  ])
  const now = await call('get_list', l.owner, l.code)
  expect(now.entries).toHaveLength(55)
  expect(names(now, 'confirmed')).toHaveLength(10)
  expect(names(now, 'confirmed').every((n) => n.startsWith('First'))).toBe(true)
})

test('people can only change their own entry, and only the organiser can manage the list', async () => {
  const l = await make(1), a = phone(), b = phone()
  await call('join_list', a, l.code, 'A'); await call('join_list', b, l.code, 'B')
  const target = (await call('get_list', b, l.code)).entries[0]
  expect(target.mine).toBe(false)
  expect(await code(call('remove_entry', b, l.code, target.id))).toBe('not_owner')
  expect(await code(call('update_list', b, l.code, 'Hacked', '', 50, false))).toBe('not_owner')
  expect(await code(call('delete_list', b, l.code))).toBe('not_owner')
  expect(await code(call('rename_me', phone(), l.code, 'Nobody'))).toBe('not_in')
  expect(await code(call('rename_me', b, l.code, 'a'))).toBe('name_taken')
  expect((await call('rename_me', b, l.code, 'Bela')).entries.map((e) => e.name)).toEqual(['A', 'Bela'])
  // Removing someone hands their place on.
  expect(names(await call('remove_entry', l.owner, l.code, target.id), 'confirmed')).toEqual(['Bela'])
  // An entry in another list cannot be removed through this one.
  const other = await make(5); await call('join_list', a, other.code, 'A')
  const far = (await call('get_list', a, other.code)).entries[0]
  await call('remove_entry', l.owner, l.code, far.id)
  expect((await call('get_list', a, other.code)).entries).toHaveLength(1)
})

test('more places let waiting people in, and nobody loses a place they have', async () => {
  const l = await make(2)
  for (const n of ['A', 'B', 'C', 'D', 'E']) await call('join_list', phone(), l.code, n)
  expect(names(await call('update_list', l.owner, l.code, 'Trip', '', 4, false), 'confirmed')).toEqual(['A', 'B', 'C', 'D'])
  expect(await code(call('update_list', l.owner, l.code, 'Trip', '', 3, false))).toBe('slots_taken')
  expect(names(await call('update_list', l.owner, l.code, 'Trip', '', null, false), 'waiting')).toEqual([])
})

test('a closed list takes no new names but people can still leave', async () => {
  const l = await make(1), a = phone()
  await call('join_list', a, l.code, 'A'); await call('join_list', phone(), l.code, 'B')
  await call('update_list', l.owner, l.code, 'Trip', '', 1, true)
  expect(await code(call('join_list', phone(), l.code, 'C'))).toBe('closed')
  expect(names(await call('leave_list', a, l.code), 'confirmed')).toEqual(['B'])
})

test('the public key cannot read or change tables, or call the private functions', async () => {
  for (const q of ['select * from lists', 'select * from entries', 'delete from entries', "update lists set slots = 999", "select private.fill(gen_random_uuid())"])
    expect(await code(db.sql.begin(async (tx) => { await tx`set local role anon`; await tx.unsafe(q) }))).toBe('42501')
})

test('nothing the app receives reveals another phone, and bad input is refused', async () => {
  const l = await make(3), a = phone()
  const seen = JSON.stringify(await call('join_list', a, l.code, 'A'))
  expect(seen).not.toMatch(/person|[0-9a-f]{64}/)
  expect(await code(call('join_list', 'short', l.code, 'X'))).toBe('bad_key')
  expect(await code(call('join_list', phone(), l.code, ' \u200b '))).toBe('no_name')
  expect(await code(call('join_list', phone(), l.code, '\u3164\u2800'))).toBe('no_name')
  expect(await code(call('join_list', phone(), l.code, 'x'.repeat(61)))).toBe('long_name')
  expect(await code(call('get_list', a, 'nope'))).toBe('no_list')
  expect(await code(call('create_list', a, 'T', '', 0))).toBe('slots')
  const sneaky = `Robert'); drop table entries;--`
  expect((await call('join_list', phone(), l.code, sneaky)).entries.map((e) => e.name)).toContain(sneaky)
})

test('every change tells open phones, without any names in the message', async () => {
  const l = await make(1), a = phone()
  await db.sql`delete from realtime.sent`
  await call('join_list', a, l.code, 'Secret Name'); await call('leave_list', a, l.code)
  await call('update_list', l.owner, l.code, 'New title', '', 1, false); await call('delete_list', l.owner, l.code)
  const sent = await db.sql`select * from realtime.sent where topic = ${'list:' + l.code}`
  expect(sent.length).toBeGreaterThanOrEqual(4)
  expect(JSON.stringify(sent)).not.toContain('Secret')
})

test('capitals match in other alphabets too', async () => {
  const l = await make(null)
  await call('join_list', phone(), l.code, 'ÉLODIE')
  expect(await code(call('join_list', phone(), l.code, 'élodie'))).toBe('name_taken')
})

test('changing the limit while people join and leave never overfills', async () => {
  const l = await make(20), people = Array.from({ length: 60 }, phone)
  await Promise.all([
    ...people.map((p, i) => call('join_list', p, l.code, 'P' + i).then(() => i % 3 ? null : call('leave_list', p, l.code))),
    ...[25, 30, 22, 28].map((n) => call('update_list', l.owner, l.code, 'Trip', '', n, false).catch((e) => { if (e.hint !== 'slots_taken') throw e })),
  ])
  const now = await call('get_list', l.owner, l.code)
  expect(now.entries).toHaveLength(40)
  expect(names(now, 'confirmed')).toHaveLength(Math.min(40, now.slots!))
})

test('two people cannot rename themselves to the same name at once', async () => {
  const l = await make(null), a = phone(), b = phone()
  await call('join_list', a, l.code, 'A'); await call('join_list', b, l.code, 'B')
  const r = await Promise.all([a, b].map((p) => code(call('rename_me', p, l.code, 'Same'))))
  expect(r.sort()).toEqual(['name_taken', 'ok'])
})

test('one phone can make 30 lists a day, even when asking all at once', async () => {
  const me = phone()
  const r = await Promise.all(Array.from({ length: 35 }, () => code(call('create_list', me, 'L', '', null))))
  expect(r.filter((x) => x === 'ok')).toHaveLength(30)
  expect(r.filter((x) => x === 'too_many')).toHaveLength(5)
})

test('no private function can be called, and signed-in roles get no table access either', async () => {
  const open = await db.sql`select p.oid::regprocedure::text f from pg_proc p join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'private' and (has_function_privilege('anon', p.oid, 'execute') or has_function_privilege('authenticated', p.oid, 'execute'))`
  expect([...open]).toEqual([])
  const tables = await db.sql`select 1 from unnest(array['anon','authenticated']) r, unnest(array['lists','entries']) t, unnest(array['select','insert','update','delete','truncate']) p where has_table_privilege(r, t, p)`
  expect([...tables]).toEqual([])
})

test('a login-only list takes Google accounts and nobody else', async () => {
  const owner = phone(), l = await call('create_list', owner, 'Trip', '', 5, true)
  expect(await code(call('join_list', phone(), l.code, 'No login'))).toBe('login')
  expect(await code(as(randomUUID(), 'join_list', [phone(), l.code, 'Made-up email'], 'email'))).toBe('login')
  const me = randomUUID()
  await Promise.all(Array.from({ length: 10 }, () => as(me, 'join_list', [phone(), l.code, 'Asha'])))
  expect(names(await call('get_list', owner, l.code), 'confirmed')).toEqual(['Asha'])
  // The previous version of the app does not send the setting. That must not switch it off.
  await call('update_list', owner, l.code, 'Trip', '', 5, false)
  expect(await code(call('join_list', phone(), l.code, 'No login'))).toBe('login')
  await call('update_list', owner, l.code, 'Trip', '', 5, false, false)
  expect(await code(call('join_list', phone(), l.code, 'No login'))).toBe('ok')
})

test('logging in brings my lists to a new phone', async () => {
  const old = phone(), next = phone(), me = randomUUID(), mine = await call('create_list', old, 'Mine', '', 2), theirs = await make(3)
  await call('join_list', old, theirs.code, 'Me')
  expect(await code(call('link_phone', old))).toBe('login')
  await as(me, 'link_phone', [old]); await as(me, 'link_phone', [old])
  const all = await as<{ code: string; owner: boolean; mine: string | null }[]>(me, 'my_lists', [next])
  expect(all.map((x) => [x.code, x.owner, x.mine]).sort()).toEqual([[mine.code, true, null], [theirs.code, false, 'confirmed']].sort())
  expect(await as(me, 'update_list', [next, mine.code, 'Renamed', '', 2, false])).toMatchObject({ title: 'Renamed', owner: true })
  expect(await code(as(randomUUID(), 'delete_list', [next, mine.code]))).toBe('not_owner')
  expect(await code(call('delete_list', old, mine.code))).toBe('not_owner') // after logging out, the phone alone is not enough
})

test('someone on a list by phone and by account keeps the earlier place only', async () => {
  const l = await make(2), key = phone(), me = randomUUID()
  await call('join_list', key, l.code, 'Me'); await as(me, 'join_list', [phone(), l.code, 'Me again']); await call('join_list', phone(), l.code, 'Next')
  await as(me, 'link_phone', [key])
  const now = await as(me, 'get_list', [phone(), l.code])
  expect(names(now, 'confirmed')).toEqual(['Me', 'Next'])
  expect(now.entries.find((e) => e.mine)?.name).toBe('Me')
})

test('logging in while others join and leave never overfills', async () => {
  const l = await make(10), keys = Array.from({ length: 40 }, phone)
  await Promise.all(keys.map(async (k, i) => {
    await call('join_list', k, l.code, 'P' + i)
    if (i % 2) await as(randomUUID(), 'link_phone', [k]); else if (i % 4) await call('leave_list', k, l.code)
  }))
  const now = await call('get_list', l.owner, l.code)
  expect(now.entries).toHaveLength(30); expect(names(now, 'confirmed')).toHaveLength(10)
})

test('a change that moves 100 people sends one message, not 100', async () => {
  const l = await make(1)
  await Promise.all(Array.from({ length: 101 }, (_, i) => call('join_list', phone(), l.code, 'P' + i)))
  await db.sql`delete from realtime.sent`
  const now = await call('update_list', l.owner, l.code, 'Trip', '', 101, false)
  expect(names(now, 'confirmed')).toHaveLength(101)
  expect(await db.sql`select 1 from realtime.sent where topic = ${'list:' + l.code}`).toHaveLength(1)
})

test('my lists shows the ones I made and the ones I joined, and the schema can be run again', async () => {
  const mine = await make(5), theirs = await make(5)
  await call('join_list', mine.owner, theirs.code, 'Me')
  await db.sql.unsafe(readFileSync(new URL('../db/schema.sql', import.meta.url), 'utf8'))
  const all = await call<{ code: string; owner: boolean; mine: string | null }[]>('my_lists', mine.owner)
  expect(all.map((x) => [x.code, x.owner, x.mine])).toEqual([[theirs.code, false, 'confirmed'], [mine.code, true, null]])
})
