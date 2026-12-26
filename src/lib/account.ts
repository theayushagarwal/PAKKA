import AsyncStorage from '@react-native-async-storage/async-storage'
import * as Crypto from 'expo-crypto'
import { openAuthSessionAsync } from 'expo-web-browser'
import { useEffect, useState } from 'react'
import { Platform } from 'react-native'
import { ApiError, forgetLink } from './api'
import { supabase } from './server'

const NEXT = 'pakka.next', ASKED = 'pakka.asked'
const GOOGLE = process.env.EXPO_PUBLIC_GOOGLE_CLIENT_ID
const random = () => [...Crypto.getRandomBytes(32)].map((b) => b.toString(16).padStart(2, '0')).join('')

// Google answers in the part of the address after #, which is never sent to a server. Read it before the router tidies it away.
const answer = Platform.OS === 'web' && typeof window !== 'undefined' && window.location.pathname === '/signed-in'
  ? new URLSearchParams(window.location.hash.slice(1)) : null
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

/**
 * On the web, asks Google directly, so Google shows this site's own address, and Supabase then checks the signed answer.
 * The random nonce ties that answer to this browser tab: a copied answer is useless anywhere else.
 */
async function askGoogle(clientId: string) {
  const nonce = random(), state = random()
  sessionStorage.setItem(ASKED, JSON.stringify({ nonce, state }))
  window.location.assign('https://accounts.google.com/o/oauth2/v2/auth?' + new URLSearchParams({
    client_id: clientId, redirect_uri: `${window.location.origin}/signed-in`, response_type: 'id_token', scope: 'openid email profile',
    nonce: await Crypto.digestStringAsync(Crypto.CryptoDigestAlgorithm.SHA256, nonce), state, prompt: 'select_account',
  }))
}

async function checkAnswer(got: URLSearchParams) {
  const asked = JSON.parse(sessionStorage.getItem(ASKED) ?? 'null') as { nonce: string; state: string } | null
  sessionStorage.removeItem(ASKED)
  const token = got.get('id_token')
  if (!supabase || !asked || !token || got.get('state') !== asked.state) throw unfinished()
  const { error } = await supabase.auth.signInWithIdToken({ provider: 'google', token, nonce: asked.nonce })
  if (error) throw unfinished()
}

/** Opens Google. On the web the page leaves and comes back to /signed-in; in the app a browser window opens on top. */
export async function logIn(next: string) {
  if (!supabase) throw new ApiError('setup', 'Login needs the online version of Pakka.')
  const web = Platform.OS === 'web', back = web ? `${window.location.origin}/signed-in` : 'pakka://signed-in'
  await AsyncStorage.setItem(NEXT, next)
  if (web && GOOGLE) return askGoogle(GOOGLE)
  const { data, error } = await supabase.auth.signInWithOAuth({ provider: 'google', options: { redirectTo: back, skipBrowserRedirect: !web, queryParams: { prompt: 'select_account' } } })
  if (error) throw unfinished()
  if (web) return
  const result = await openAuthSessionAsync(data.url!, back)
  if (result.type === 'success') await finish(new URL(result.url).searchParams.get('code'))
}

// Android can report the same login twice, once here and once by opening /signed-in. The code works only once.
const done = new Map<string, Promise<void>>()
export function finish(code: string | null | undefined) {
  if (answer?.has('state')) {
    if (!done.has('answer')) done.set('answer', checkAnswer(answer))
    return done.get('answer')!
  }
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
