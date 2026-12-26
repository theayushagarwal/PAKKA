import type { ExpoConfig } from 'expo/config'

// The address the shared links use, for example https://pakka.vercel.app
const site = process.env.EXPO_PUBLIC_SITE
const host = site?.startsWith('https://') ? new URL(site).host : null

const config: ExpoConfig = {
  name: 'Pakka',
  slug: 'pakka',
  scheme: 'pakka',
  version: '1.0.0',
  orientation: 'portrait',
  icon: './assets/icon.png',
  userInterfaceStyle: 'light',
  ios: { supportsTablet: true, bundleIdentifier: 'com.theayushagarwal.pakka' },
  android: {
    package: 'com.theayushagarwal.pakka',
    // Exports go through the share sheet, so the app never needs to see the phone's files.
    // Drawing over other apps is only used by React Native's developer tools.
    blockedPermissions: ['android.permission.READ_EXTERNAL_STORAGE', 'android.permission.WRITE_EXTERNAL_STORAGE', 'android.permission.SYSTEM_ALERT_WINDOW'],
    adaptiveIcon: { backgroundColor: '#0A7A4B', foregroundImage: './assets/android-icon-foreground.png', monochromeImage: './assets/android-icon-monochrome.png' },
    // List links open in the app when it is installed, and in the browser when it is not.
    ...(host && { intentFilters: [{ action: 'VIEW', autoVerify: true, data: [{ scheme: 'https', host, pathPrefix: '/l/' }], category: ['BROWSABLE', 'DEFAULT'] }] }),
  },
  web: { favicon: './assets/favicon.png', output: 'single', bundler: 'metro' },
  plugins: ['expo-router', 'expo-status-bar', 'expo-sharing', 'expo-font', 'expo-secure-store', 'expo-web-browser'],
  experiments: { typedRoutes: false },
  owner: 'theayushcodes',
  extra: { eas: { projectId: 'c4237be1-a2c2-4589-83a0-287a2dec759b' } },
}
export default config
