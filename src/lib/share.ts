import * as Clipboard from 'expo-clipboard'
import { File, Paths } from 'expo-file-system'
import * as Print from 'expo-print'
import * as Sharing from 'expo-sharing'
import { Linking, Platform } from 'react-native'
import type { List } from './api'
import { fileName, toCsv, toHtml, toText } from './export'

const site = (process.env.EXPO_PUBLIC_SITE ?? '').replace(/\/$/, '')
export const linkTo = (code: string) => `${site}/l/${code}`

export const copy = (text: string) => Clipboard.setStringAsync(text)
export const whatsapp = (text: string) => Linking.openURL(`https://wa.me/?text=${encodeURIComponent(text)}`)
export const inviteText = (l: List) => `${l.title}\nAdd your name here: ${linkTo(l.code)}`
export const listText = (l: List) => toText(l, l.closed ? undefined : linkTo(l.code))

export async function shareCsv(l: List) {
  if (Platform.OS === 'web') {
    const a = document.createElement('a')
    a.href = URL.createObjectURL(new Blob([toCsv(l)], { type: 'text/csv;charset=utf-8' }))
    a.download = `${fileName(l.title)}.csv`
    a.click()
    setTimeout(() => URL.revokeObjectURL(a.href), 10_000)
    return
  }
  const file = new File(Paths.cache, `${fileName(l.title)}.csv`)
  if (file.exists) file.delete()
  file.create()
  await file.write(toCsv(l))
  await Sharing.shareAsync(file.uri, { mimeType: 'text/csv', UTI: 'public.comma-separated-values-text', dialogTitle: l.title })
}

export async function sharePdf(l: List) {
  if (Platform.OS === 'web') {
    // Safari on iPhone and iPad prints the page around a hidden frame, so there the list gets its own tab.
    if (/iP(hone|ad|od)/.test(navigator.userAgent) || (navigator.userAgent.includes('Mac') && navigator.maxTouchPoints > 1)) {
      const tab = window.open('', '_blank')
      if (tab) { tab.document.write(toHtml(l)); tab.document.close(); tab.focus(); tab.print(); return }
    }
    // The browser's own print window saves the PDF.
    const frame = document.createElement('iframe')
    frame.style.cssText = 'position:fixed;width:0;height:0;border:0'
    frame.srcdoc = toHtml(l)
    frame.onload = () => { frame.contentWindow?.focus(); frame.contentWindow?.print(); setTimeout(() => frame.remove(), 60_000) }
    document.body.append(frame)
    return
  }
  const made = await Print.printToFileAsync({ html: toHtml(l) })
  const named = new File(Paths.cache, `${fileName(l.title)}.pdf`)
  if (named.exists) named.delete()
  await new File(made.uri).move(named)
  await Sharing.shareAsync(named.uri, { mimeType: 'application/pdf', UTI: 'com.adobe.pdf', dialogTitle: l.title })
}
