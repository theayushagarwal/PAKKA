import AsyncStorage from '@react-native-async-storage/async-storage'
import { createClient, type SupabaseClient } from '@supabase/supabase-js'
import { useCallback, useEffect, useRef, useState } from 'react'
import { AppState } from 'react-native'
import { api, ApiError, PUBLIC_KEY, says, SERVER, type List } from './api'

let client: SupabaseClient | null = null
const realtime = () => SERVER.startsWith('https://')
  ? (client ??= createClient(SERVER, PUBLIC_KEY, { auth: { persistSession: false, autoRefreshToken: false } }))
  : null

/** One list, kept up to date while the screen is open. */
export function useList(code: string) {
  const [list, setList] = useState<List | null>(null)
  const [problem, setProblem] = useState<{ code: string; message: string } | null>(null)
  const asked = useRef(0), shown = useRef(0)
  const asking = useRef(false), more = useRef(false)

  /** Runs a call and shows its answer, unless the answer to a later call is already on screen. */
  const run = useCallback(async (work: () => Promise<List>): Promise<List> => {
    const turn = ++asked.current
    const next = await work()
    if (turn > shown.current) {
      shown.current = turn
      setList(next); setProblem(null)
      void AsyncStorage.setItem(`list.${code}`, JSON.stringify(next)).catch(() => {})
      return next
    }
    // The later call may have read the list before this change reached it, so look once more.
    const last = ++asked.current
    const fresh = await api.get(code).catch(() => null)
    if (fresh && last > shown.current) { shown.current = last; setList(fresh) }
    return next
  }, [code])

  /** Asks for the list. Only one request runs at a time; anything that comes in meanwhile causes one more. */
  const refresh = useCallback(async () => {
    if (asking.current) { more.current = true; return }
    asking.current = true
    do {
      more.current = false
      const turn = asked.current + 1
      try { await run(() => api.get(code)) } catch (e) {
        if (turn < shown.current) continue // a later call already worked
        const why = e instanceof ApiError ? e.code : 'unknown'
        if (why === 'no_list') { setList(null); void AsyncStorage.removeItem(`list.${code}`).catch(() => {}) }
        setProblem({ code: why, message: why === 'no_list' && shown.current ? 'The organiser deleted this list.' : says(e) })
      }
    } while (more.current)
    asking.current = false
  }, [code, run])

  useEffect(() => {
    let open = true, live = false, soon: ReturnType<typeof setTimeout> | undefined
    // Show the last copy at once, so a slow network does not mean a blank screen.
    void AsyncStorage.getItem(`list.${code}`).then((old) => { if (open && old && shown.current === 0) setList(JSON.parse(old)) }).catch(() => {})
    void refresh()

    // When many people join together, ask once for the group of changes.
    const nudge = () => { if (open) soon ??= setTimeout(() => { soon = undefined; void refresh() }, 250 + Math.random() * 250) }
    const channel = realtime()?.channel(`list:${code}`).on('broadcast', { event: 'changed' }, nudge)
      .subscribe((s) => { const was = live; live = s === 'SUBSCRIBED'; if (live && !was) nudge() })

    // A safety net: check often without a live connection, and now and then with one.
    let beats = 0
    const beat = setInterval(() => { if (AppState.currentState !== 'background' && !asking.current && (!live || ++beats % 10 === 0)) void refresh() }, 4000)
    const wake = AppState.addEventListener('change', (s) => { if (s === 'active') void refresh() })
    return () => { open = false; clearInterval(beat); clearTimeout(soon); wake.remove(); if (channel) void realtime()?.removeChannel(channel) }
  }, [code, refresh])

  return { list, problem, refresh, run }
}
