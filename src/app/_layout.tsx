import { AnekLatin_400Regular, AnekLatin_600SemiBold, AnekLatin_700Bold, useFonts } from '@expo-google-fonts/anek-latin'
import { Stack } from 'expo-router'
import { StatusBar } from 'expo-status-bar'
import { KeyboardAvoidingView, Platform } from 'react-native'
import { c, font } from '../lib/theme'

// Opening a shared link still leaves a way back to the home screen.
export const unstable_settings = { anchor: 'index' }

export default function Layout() {
  const [ready, failed] = useFonts({ AnekLatin_400Regular, AnekLatin_600SemiBold, AnekLatin_700Bold })
  if (!ready && !failed) return null
  return (
    // Android draws the keyboard on top of the app, so every screen has to shrink to stay above it. The screens handle iPhone themselves.
    <KeyboardAvoidingView style={{ flex: 1, backgroundColor: c.desk }} behavior="padding" enabled={Platform.OS === 'android'}>
      <StatusBar style="dark" />
      <Stack screenOptions={{
        headerStyle: { backgroundColor: c.desk }, headerShadowVisible: false, headerTintColor: c.action,
        headerTitleStyle: { fontFamily: font.medium, color: c.ink }, contentStyle: { backgroundColor: c.desk },
      }}>
        <Stack.Screen name="index" options={{ headerShown: false, title: 'Pakka' }} />
        <Stack.Screen name="new" options={{ title: 'New list' }} />
        <Stack.Screen name="signed-in" options={{ headerShown: false, title: 'Pakka' }} />
        <Stack.Screen name="privacy" options={{ title: 'Privacy' }} />
        <Stack.Screen name="edit/[code]" options={{ title: 'Edit list' }} />
        <Stack.Screen name="l/[code]" options={{ title: '' }} />
      </Stack>
    </KeyboardAvoidingView>
  )
}
