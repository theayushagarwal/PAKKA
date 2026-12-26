import AsyncStorage from '@react-native-async-storage/async-storage'
import * as Crypto from 'expo-crypto'
import * as SecureStore from 'expo-secure-store'
import { Platform } from 'react-native'
import { PUBLIC_KEY, SERVER, supabase } from './server'

export type Entry = { id: string; name: string; status: 'confirmed' | 'waiting'; mine: boolean; joinedAt: string }
export type List = { code: string; title: string; note: string; slots: number | null; closed: boolean; loginOnly: boolean; owner: boolean; entries: Entry[] }
export type Summary = { code: string; title: string; slots: number | null; closed: boolean; owner: boolean; mine: Entry['status'] | null; confirmed: number; waiting: number }

export class ApiError extends Error {
  code: string
  constructor(code: string, message: string) { super(message); this.code = code }
}
export const says = (e: unknown) => e instanceof ApiError ? e.message : 'Something went wrong. Try again.'

// This phone's identity: 256 random bits kept in the phone's secure storage.
// Whoever has it can edit this person's entries, so it is only ever sent to our server.
const KEY = 'pakka.key'
const store = Platform.OS === 'web'
  ? { get: async () => localStorage.getItem(KEY), set: async (v: string) => localStorage.setItem(KEY, v) }
  : { get: () => SecureStore.getItemAsync(KEY), set: (v: string) => SecureStore.setItemAsync(KEY, v) }

let key: Promise<string> | null = null
function phoneKey() {
  // One shared promise, so two calls at the first launch cannot make two keys.
  return key ??= (async () => {
    const saved = await store.get()
    if (saved && /^[0-9a-f]{64}$/.test(saved)) return saved
    const made = [...Crypto.getRandomBytes(32)].map((b) => b.toString(16).padStart(2, '0')).join('')
    await store.set(made)
    // If two tabs opened together, both now use the key that was saved last.
    return await store.get() ?? made
  })().catch(() => { key = null; throw new ApiError('storage', 'This phone is not letting Pakka save anything. Leave private mode or free some space, then try again.') })
}

/** The Google login, if there is one. */
async function session() {
  if (!supabase) return null
  const { data, error } = await supabase.auth.getSession()
  // Still logged in but could not renew it. Going on as a stranger could add the same person twice.
  if (error && error.name === 'AuthRetryableFetchError') throw new ApiError('offline', OFFLINE)
  return data.session
}
const OFFLINE = 'No connection. Check your internet and try again.'

// The first request after logging in moves this phone's lists to the account.
const LINKED = 'pakka.linked'
let linking: Promise<void> | null = null
async function link(account: string) {
  if (await AsyncStorage.getItem(LINKED) === account) return
  await (linking ??= call<null>('link_phone', {}).then(() => AsyncStorage.setItem(LINKED, account)).finally(() => { linking = null }))
}
export const forgetLink = () => AsyncStorage.removeItem(LINKED)

async function send(fn: string, body: string, token?: string) {
  // Without this, a build with a missing setting would send the key to the wrong place.
  if (!SERVER) throw new ApiError('setup', 'This copy of Pakka has no server set up.')
  const stop = new AbortController()
  const timer = setTimeout(() => stop.abort(), 12_000)
  try {
    const res = await fetch(`${SERVER}/rest/v1/rpc/${fn}`, {
      method: 'POST', body, signal: stop.signal,
      headers: { 'content-type': 'application/json', apikey: PUBLIC_KEY, ...(token && { authorization: `Bearer ${token}` }) },
    })
    return { ok: res.ok, status: res.status, text: await res.text() } // the time limit covers the body too
  } catch { return null } finally { clearTimeout(timer) }
}

/** `again`: calls that do no harm when repeated are sent again if the network drops. */
async function call<T>(fn: string, args: object, again = true): Promise<T> {
  const login = await session(), token = login?.access_token
  if (login && fn !== 'link_phone') await link(login.user.id)
  const body = JSON.stringify({ p_key: await phoneKey(), ...args })
  let res = await send(fn, body, token)
  for (let i = 1; again && i <= 2 && (!res || res.status >= 502); i++) {
    await new Promise((r) => setTimeout(r, 600 * i + Math.random() * 400))
    res = await send(fn, body, token)
  }
  if (!res) throw new ApiError('offline', OFFLINE)
  let data: any = null
  try { data = res.text ? JSON.parse(res.text) : null } catch { /* handled below */ }
  if (res.ok) return data as T
  if (data?.code === 'P0001') throw new ApiError(data.hint ?? 'refused', data.message)
  if (res.status === 401 && login) {
    await supabase?.auth.signOut({ scope: 'local' })
    throw new ApiError('login', 'Your login has ended. Log in again.')
  }
  throw new ApiError('server', 'The server had a problem. Try again in a moment.')
}

export type Details = { title: string; note: string; slots: number | null; loginOnly: boolean }
export const api = {
  mine: () => call<Summary[]>('my_lists', {}),
  get: (code: string) => call<List>('get_list', { p_code: code }),
  create: (d: Details) => call<List>('create_list', { p_title: d.title, p_note: d.note, p_slots: d.slots, p_login_only: d.loginOnly }, false),
  update: (code: string, d: Details & { closed: boolean }) =>
    call<List>('update_list', { p_code: code, p_title: d.title, p_note: d.note, p_slots: d.slots, p_closed: d.closed, p_login_only: d.loginOnly }),
  join: (code: string, name: string) => call<List>('join_list', { p_code: code, p_name: name }),
  rename: (code: string, name: string) => call<List>('rename_me', { p_code: code, p_name: name }),
  leave: (code: string) => call<List>('leave_list', { p_code: code }),
  remove: (code: string, entry: string) => call<List>('remove_entry', { p_code: code, p_entry: entry }),
  drop: (code: string) => call<null>('delete_list', { p_code: code }, false),
}
