import { router, useLocalSearchParams } from 'expo-router'
import { useEffect, useState } from 'react'
import { ActivityIndicator, ScrollView, View } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { ListForm } from '../../components/ListForm'
import { Button, Confirm, Problem, Txt } from '../../components/ui'
import { api, says, type List } from '../../lib/api'
import { c } from '../../lib/theme'

export default function EditList() {
  const edge = useSafeAreaInsets()
  const { code } = useLocalSearchParams<{ code: string }>()
  const [list, setList] = useState<List | null>(null)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  useEffect(() => { api.get(code).then(setList, (e) => setError(says(e))) }, [code])

  const back = () => router.canGoBack() ? router.back() : router.replace(`/l/${code}`)
  async function act(work: () => Promise<unknown>, then: () => void) {
    setBusy(true); setError('')
    try { await work(); then() } catch (e) { setError(says(e)) } finally { setBusy(false) }
  }
  return (
    <ScrollView keyboardShouldPersistTaps="handled" automaticallyAdjustKeyboardInsets contentContainerStyle={{ padding: 20, paddingBottom: edge.bottom + 32, gap: 28, width: '100%', maxWidth: 560, alignSelf: 'center' }}>
      {!!error && <Problem>{error}</Problem>}
      {!list && !error && <ActivityIndicator color={c.action} />}
      {list && !list.owner && <Problem>Only the organiser can change this list.</Problem>}
      {list?.owner && <>
        <ListForm start={list} action="Save changes" onSave={async (d) => { await api.update(code, { ...d, closed: list.closed }); back() }} />
        <View style={{ gap: 10 }}>
          <Txt>{list.closed ? 'This list is closed. Nobody new can join.' : 'Close the list to stop new names. People can still leave.'}</Txt>
          <Button kind="quiet" busy={busy} label={list.closed ? 'Open the list again' : 'Close the list'}
            onPress={() => act(() => api.update(code, { title: list.title, note: list.note, slots: list.slots, loginOnly: list.loginOnly, closed: !list.closed }), back)} />
        </View>
        <Confirm ask="Delete the list" question="This deletes the list and every name on it. It cannot be undone." yes="Delete" busy={busy}
          onYes={() => act(() => api.drop(code), () => router.dismissTo('/'))} />
      </>}
    </ScrollView>
  )
}
