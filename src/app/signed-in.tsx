import { router, useLocalSearchParams } from 'expo-router'
import { useEffect, useState } from 'react'
import { ActivityIndicator, View } from 'react-native'
import { Button, Problem } from '../components/ui'
import { finish, nextPage } from '../lib/account'
import { says } from '../lib/api'
import { c } from '../lib/theme'

/** Google sends people back here. */
export default function SignedIn() {
  const { code } = useLocalSearchParams<{ code?: string }>()
  const [error, setError] = useState('')
  const leave = async () => router.replace(await nextPage() as '/')
  useEffect(() => { finish(code).then(leave, (e) => setError(says(e))) }, [code])
  return (
    <View style={{ flex: 1, justifyContent: 'center', padding: 24, gap: 14, width: '100%', maxWidth: 560, alignSelf: 'center' }}>
      {error ? <><Problem>{error}</Problem><Button label="Go back" onPress={leave} /></> : <ActivityIndicator color={c.action} accessibilityLabel="Logging you in" />}
    </View>
  )
}
