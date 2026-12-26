import { router } from 'expo-router'
import { ScrollView } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { ListForm } from '../components/ListForm'
import { api } from '../lib/api'

export default function NewList() {
  const edge = useSafeAreaInsets()
  return (
    <ScrollView keyboardShouldPersistTaps="handled" automaticallyAdjustKeyboardInsets contentContainerStyle={{ padding: 20, paddingBottom: edge.bottom + 32, width: '100%', maxWidth: 560, alignSelf: 'center' }}>
      <ListForm action="Make list" onSave={async (d) => { const l = await api.create(d); router.replace(`/l/${l.code}`) }} />
    </ScrollView>
  )
}
