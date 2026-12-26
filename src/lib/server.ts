import AsyncStorage from '@react-native-async-storage/async-storage'
import { createClient } from '@supabase/supabase-js'

export const SERVER = (process.env.EXPO_PUBLIC_SUPABASE_URL ?? '').replace(/\/+$/, '')
export const PUBLIC_KEY = process.env.EXPO_PUBLIC_SUPABASE_KEY ?? ''

/** Used for logins and live updates. The practice server on your own computer has neither. */
export const supabase = SERVER.startsWith('https://')
  ? createClient(SERVER, PUBLIC_KEY, { auth: { storage: AsyncStorage, storageKey: 'pakka.login', flowType: 'pkce', detectSessionInUrl: false } })
  : null
