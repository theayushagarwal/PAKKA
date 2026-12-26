import { Linking, ScrollView, View } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { Button, Txt } from '../components/ui'
import { font } from '../lib/theme'

const parts = [
  ['What Pakka keeps', 'The lists you make, the names people type on them and when they joined. Your phone gets a random key so it can prove an entry is yours. We keep only a scrambled copy of that key.'],
  ['If you log in with Google', 'Google gives us your name, email address, profile picture and account number. We use them only to recognise you, so your lists follow you to a new phone. Other people on a list never see your email. We never see your Google password.'],
  ['Who can see a list', 'Anyone who has its link. Do not put anything private in a name or in the details.'],
  ['Where it is kept', 'In a Supabase database in Mumbai. The website runs on Vercel. There are no ads and no tracking.'],
  ['Deleting it', 'Leaving a list deletes your name from it. Deleting a list deletes every name on it. To have your login deleted, open an issue on the project page and say that you want this. Do not write your email there; we will tell you how to send it.'],
]

export default function Privacy() {
  const edge = useSafeAreaInsets()
  return (
    <ScrollView contentContainerStyle={{ padding: 20, paddingBottom: edge.bottom + 32, gap: 22, width: '100%', maxWidth: 560, alignSelf: 'center' }}>
      <Txt>Pakka is a student project by Ayush Agarwal, made for CSI-VIT.</Txt>
      {parts.map(([title, text]) => (
        <View key={title} style={{ gap: 4 }}>
          <Txt accessibilityRole="header" style={{ fontFamily: font.medium, fontSize: 20 }}>{title}</Txt>
          <Txt>{text}</Txt>
        </View>
      ))}
      <Button kind="quiet" label="Open the project page" onPress={() => void Linking.openURL('https://github.com/theayushagarwal/PAKKA/issues')} />
    </ScrollView>
  )
}
