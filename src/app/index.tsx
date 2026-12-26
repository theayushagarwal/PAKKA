import { router, useFocusEffect } from 'expo-router'
import { useCallback, useState } from 'react'
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, View } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { Button, Field, Problem, Txt } from '../components/ui'
import { logIn, logOut, useAccount } from '../lib/account'
import { api, says, type Summary } from '../lib/api'
import { codeFrom } from '../lib/export'
import { c, font } from '../lib/theme'

export default function Home() {
  const edge = useSafeAreaInsets()
  const [lists, setLists] = useState<Summary[] | null>(null)
  const [error, setError] = useState('')
  const email = useAccount()
  const [link, setLink] = useState('')
  const [badLink, setBadLink] = useState(false)

  const load = useCallback(() => { api.mine().then((l) => { setLists(l); setError('') }, (e) => setError(says(e))) }, [email])
  useFocusEffect(load)

  function open() {
    const code = codeFrom(link)
    if (!code) return setBadLink(true)
    setLink(''); router.push(`/l/${code}`)
  }
  return (
    <ScrollView keyboardShouldPersistTaps="handled" automaticallyAdjustKeyboardInsets contentContainerStyle={[s.page, { paddingTop: edge.top + 28, paddingBottom: edge.bottom + 32 }]}>
      <View>
        <Txt accessibilityRole="header" style={s.brand}>Pakka</Txt>
        <Txt style={{ color: c.soft }}>Sign-up lists where no name gets lost.</Txt>
      </View>
      <Button label="Make a list" onPress={() => router.push('/new')} />
      {!!error && <><Problem>{error}</Problem><Button kind="quiet" label="Try again" onPress={load} /></>}
      {!lists && !error && <ActivityIndicator color={c.action} style={{ marginTop: 24 }} />}
      {lists && lists.length > 0 && (
        <View>
          <Txt accessibilityRole="header" style={s.h2}>Your lists</Txt>
          <View style={s.sheet}>
            {lists.map((l, i) => (
              <Pressable key={l.code} accessibilityRole="link" onPress={() => router.push(`/l/${l.code}`)} style={({ pressed }) => [s.row, i > 0 && s.ruled, pressed && { backgroundColor: c.desk }]}>
                <View style={{ flex: 1 }}>
                  <Txt style={{ fontFamily: font.medium, fontSize: 18 }}>{l.title}</Txt>
                  <Txt style={s.soft}>{l.slots ? `${l.confirmed} of ${l.slots} places taken` : `${l.confirmed} ${l.confirmed === 1 ? 'name' : 'names'}`}{l.waiting > 0 ? `, ${l.waiting} waiting` : ''}{l.closed ? '. Closed' : ''}</Txt>
                </View>
                {l.mine ? <Txt style={[s.tag, { color: l.mine === 'confirmed' ? c.stamp : c.wait }]}>{l.mine === 'confirmed' ? 'Pakka' : 'Waiting'}</Txt>
                  : l.owner && <Txt style={[s.tag, { color: c.soft }]}>Yours</Txt>}
              </Pressable>
            ))}
          </View>
        </View>
      )}
      <View style={{ gap: 12 }}>
        <Field label="Got a link?" value={link} onChangeText={(t) => { setLink(t); setBadLink(false) }} autoCapitalize="none" autoCorrect={false} placeholder="Paste it here" onSubmitEditing={open} returnKeyType="go" />
        {badLink && <Problem>That is not a Pakka link. Copy the whole link from the message.</Problem>}
        <Button kind="quiet" label="Open list" disabled={!link.trim()} onPress={open} />
      </View>
      <View style={{ gap: 12 }}>
        {email ? <>
          <Txt>Logged in as {email}. Your lists are on every phone where you log in.</Txt>
          <Button kind="quiet" label="Log out" onPress={() => void logOut()} />
        </> : email === null && <>
          <Txt>Getting a new phone? Log in and your lists come with you.</Txt>
          <Button kind="quiet" label="Log in with Google" onPress={() => { logIn('/').catch((e) => setError(says(e))) }} />
        </>}
        <Pressable accessibilityRole="link" onPress={() => router.push('/privacy')} style={{ alignSelf: 'flex-start', paddingVertical: 10 }}><Txt style={{ color: c.action }}>Privacy</Txt></Pressable>
      </View>
    </ScrollView>
  )
}

const s = StyleSheet.create({
  page: { paddingHorizontal: 20, gap: 24, width: '100%', maxWidth: 560, alignSelf: 'center' },
  brand: { fontFamily: font.bold, fontSize: 44, lineHeight: 52, letterSpacing: -1 },
  h2: { fontFamily: font.medium, fontSize: 20, marginBottom: 8 },
  sheet: { backgroundColor: c.sheet, borderRadius: 4, overflow: 'hidden' },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 16, paddingVertical: 13 },
  ruled: { borderTopWidth: 1, borderTopColor: c.line },
  soft: { color: c.soft, fontSize: 16 },
  tag: { fontFamily: font.medium, fontSize: 16 },
})
