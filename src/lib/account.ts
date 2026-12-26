import AsyncStorage from '@react-native-async-storage/async-storage'
import { openAuthSessionAsync } from 'expo-web-browser'
import { useEffect, useState } from 'react'
import { Platform } from 'react-native'
import { ApiError, forgetLink } from './api'
import { supabase } from './server'

const NEXT = 'pakka.next'
const unfinished = () => new ApiError('login', 'The login was not finished. Try again.')

/** The email of the Google account, null when logged out, undefined until we know. */
export function useAccount() {
  const [email, setEmail] = useState<string | null | undefined>(supabase ? undefined : null)
  useEffect(() => {
    const sub = supabase?.auth.onAuthStateChange((_, session) => setEmail(session?.user.email ?? null)).data.subscription
    return () => sub?.unsubscribe()
  }, [])
  return email
}

/** Opens Google. On the web the page leaves and comes back to /signed-in; in the app a browser window opens on top. */
export async function logIn(next: string) {
  if (!supabase) throw new ApiError('setup', 'Login needs the online version of Pakka.')
  const web = Platform.OS === 'web', back = web ? `${window.location.origin}/signed-in` : 'pakka://signed-in'
  await AsyncStorage.setItem(NEXT, next)
  const { data, error } = await supabase.auth.signInWithOAuth({ provider: 'google', options: { redirectTo: back, skipBrowserRedirect: !web, queryParams: { prompt: 'select_account' } } })
  if (error) throw unfinished()
  if (web) return
  const result = await openAuthSessionAsync(data.url!, back)
  if (result.type === 'success') await finish(new URL(result.url).searchParams.get('code'))
}

// Android can report the same login twice, once here and once by opening /signed-in. The code works only once.
const done = new Map<string, Promise<void>>()
export function finish(code: string | null | undefined) {
  if (!code || !supabase) return Promise.reject(unfinished())
  if (!done.has(code)) done.set(code, supabase.auth.exchangeCodeForSession(code).then(({ error }) => { if (error) throw unfinished() }))
  return done.get(code)!
}

/** Where to go after logging in. Only ever a page of this app. */
export async function nextPage() {
  const next = await AsyncStorage.getItem(NEXT)
  return next && /^\/l\/[0-9a-f]{20}$/.test(next) ? next : '/'
}

export async function logOut() {
  await supabase?.auth.signOut({ scope: 'local' })
  await forgetLink()
}
