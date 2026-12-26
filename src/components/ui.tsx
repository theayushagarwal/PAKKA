import { useEffect, useRef, useState, type ReactNode } from 'react'
import { AccessibilityInfo, ActivityIndicator, Animated, Pressable, StyleSheet, Text, TextInput, View, type TextInputProps, type TextProps } from 'react-native'
import { c, font } from '../lib/theme'

export const Txt = ({ style, ...p }: TextProps) => <Text {...p} style={[s.text, style]} />

export function Button({ label, onPress, kind = 'main', busy, disabled, says }: { label: string; says?: string; onPress: () => void; kind?: 'main' | 'quiet' | 'bad'; busy?: boolean; disabled?: boolean }) {
  const off = busy || disabled
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={says} accessibilityState={{ disabled: off, busy }} disabled={off} onPress={onPress}
      style={({ pressed }) => [s.button, s[kind], pressed && s.pressed, off && s.off]}>
      {busy && <ActivityIndicator color={kind === 'quiet' ? c.action : '#fff'} />}
      <Text style={[s.buttonText, kind === 'quiet' && { color: c.action }]}>{label}</Text>
    </Pressable>
  )
}

export function Field({ label, help, ...p }: TextInputProps & { label: string; help?: string }) {
  const [on, setOn] = useState(false)
  return (
    <View style={{ gap: 6 }}>
      <Txt style={{ fontFamily: font.medium }}>{label}</Txt>
      <TextInput accessibilityLabel={label} accessibilityHint={help} placeholderTextColor={c.soft} {...p}
        onFocus={(e) => { setOn(true); p.onFocus?.(e) }} onBlur={(e) => { setOn(false); p.onBlur?.(e) }}
        style={[s.field, on && s.fieldOn, p.multiline && { minHeight: 88, textAlignVertical: 'top' }, p.style]} />
      {help && <Txt style={s.help}>{help}</Txt>}
    </View>
  )
}

export const Problem = ({ children }: { children: ReactNode }) => (
  <View accessibilityRole="alert" accessibilityLiveRegion="polite" style={s.problem}><Txt style={{ color: c.bad }}>{children}</Txt></View>
)

/** Asks once more, in place, before something that cannot be undone. */
export function Confirm({ ask, question, yes, onYes, busy }: { ask: string; question: string; yes: string; onYes: () => void; busy?: boolean }) {
  const [open, setOpen] = useState(false)
  if (!open) return <Button kind="quiet" label={ask} onPress={() => setOpen(true)} />
  return (
    <View style={{ gap: 10 }}>
      <Txt>{question}</Txt>
      <View style={s.pair}>
        <View style={{ flex: 1 }}><Button kind="quiet" label="Keep it" onPress={() => setOpen(false)} /></View>
        <View style={{ flex: 1 }}><Button kind="bad" label={yes} busy={busy} onPress={onYes} /></View>
      </View>
    </View>
  )
}

/** The rubber stamp on your own line. It lands once, when your place is decided. */
export function Stamp({ text, wait }: { text: string; wait?: boolean }) {
  const at = useRef(new Animated.Value(1)).current
  const first = useRef(true)
  useEffect(() => {
    let live = true
    void AccessibilityInfo.isReduceMotionEnabled().then((still) => {
      if (!live || still) return
      at.setValue(first.current ? 1.5 : 1.9); first.current = false
      Animated.spring(at, { toValue: 1, speed: 26, bounciness: 7, useNativeDriver: true }).start()
    })
    return () => { live = false }
  }, [wait, at]) // moving up the waitlist is not a new stamp
  const ink = wait ? c.wait : c.stamp
  return (
    <Animated.View style={[s.stamp, { borderColor: ink, transform: [{ rotate: '-5deg' }, { scale: at }] }]}>
      <Text style={[s.stampText, { color: ink }]}>{text}</Text>
    </Animated.View>
  )
}

const s = StyleSheet.create({
  text: { fontFamily: font.text, fontSize: 17, lineHeight: 24, color: c.ink },
  button: { minHeight: 48, paddingHorizontal: 18, borderRadius: 8, flexDirection: 'row', gap: 8, alignItems: 'center', justifyContent: 'center' },
  main: { backgroundColor: c.action },
  bad: { backgroundColor: c.bad },
  quiet: { backgroundColor: c.sheet, borderWidth: 1.5, borderColor: c.line },
  pressed: { opacity: 0.8 },
  off: { opacity: 0.55 },
  buttonText: { fontFamily: font.medium, fontSize: 17, color: '#fff' },
  field: { fontFamily: font.text, fontSize: 18, color: c.ink, backgroundColor: c.sheet, borderWidth: 1.5, borderColor: '#76869A', borderRadius: 8, paddingHorizontal: 14, paddingVertical: 11 },
  fieldOn: { borderColor: c.action },
  help: { fontSize: 15, lineHeight: 21, color: c.soft },
  problem: { backgroundColor: c.badWash, borderRadius: 8, padding: 14 },
  pair: { flexDirection: 'row', gap: 10 },
  stamp: { borderWidth: 2.5, borderRadius: 5, paddingHorizontal: 8, paddingTop: 2 },
  stampText: { fontFamily: font.bold, fontSize: 16, lineHeight: 22 },
})
