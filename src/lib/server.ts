import AsyncStorage from '@react-native-async-storage/async-storage'
import { createClient } from '@supabase/supabase-js'
import * as Crypto from 'expo-crypto'
import { Platform } from 'react-native'

// Phones lack the browser's crypto object, and without it the login library falls back to weak random numbers.
if (Platform.OS !== 'web' && !globalThis.crypto?.subtle) {
  Object.defineProperty(globalThis, 'crypto', { configurable: true, value: {
    getRandomValues: Crypto.getRandomValues, randomUUID: Crypto.randomUUID,
    subtle: { digest: (_: string, data: BufferSource) => Crypto.digest(Crypto.CryptoDigestAlgorithm.SHA256, data) },
  } })
}

export const SERVER = (process.env.EXPO_PUBLIC_SUPABASE_URL ?? '').replace(/\/+$/, '')
export const PUBLIC_KEY = process.env.EXPO_PUBLIC_SUPABASE_KEY ?? ''

/** Used for logins and live updates. The practice server on your own computer has neither. */
export const supabase = SERVER.startsWith('https://')
  ? createClient(SERVER, PUBLIC_KEY, { auth: { storage: AsyncStorage, storageKey: 'pakka.login', flowType: 'pkce', detectSessionInUrl: false } })
  : null
