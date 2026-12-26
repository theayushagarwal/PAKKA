import { useState } from 'react'
import { Pressable, Switch, View } from 'react-native'
import { says, type Details } from '../lib/api'
import { c } from '../lib/theme'
import { Button, Field, Problem, Txt } from './ui'

/** Used to make a list and to change one. */
export function ListForm({ start, action, onSave }: { start?: Details; action: string; onSave: (d: Details) => Promise<void> }) {
  const [title, setTitle] = useState(start?.title ?? '')
  const [note, setNote] = useState(start?.note ?? '')
  const [slots, setSlots] = useState(start?.slots ? String(start.slots) : '')
  const [loginOnly, setLoginOnly] = useState(start?.loginOnly ?? false)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)

  async function save() {
    if (!title.trim()) return setError('Give the list a title first.')
    const n = slots.trim() === '' ? null : Number(slots)
    if (n !== null && (!Number.isInteger(n) || n < 1 || n > 1000)) return setError('Places must be a number from 1 to 1000, or empty for no limit.')
    setBusy(true); setError('')
    try { await onSave({ title, note, slots: n, loginOnly }) } catch (e) { setError(says(e)) } finally { setBusy(false) }
  }
  return (
    <View style={{ gap: 20 }}>
      <Field label="What is the list for?" value={title} onChangeText={setTitle} maxLength={80} placeholder="Goa trip, bus seats" autoFocus={!start} />
      <Field label="Number of places" value={slots} onChangeText={setSlots} keyboardType="number-pad" maxLength={4} placeholder="No limit"
        help="When these are taken, new names go on a waitlist." />
      <Field label="Details (optional)" value={note} onChangeText={setNote} maxLength={300} multiline placeholder="Leaving Friday 6 am from the main gate" />
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 14 }}>
        <Pressable accessible={false} focusable={false} style={{ flex: 1 }} onPress={() => setLoginOnly(!loginOnly)}>
          <Txt>Only people with a Google login can join</Txt>
          <Txt style={{ fontSize: 15, lineHeight: 21, color: c.soft }}>Keeps out fake names. When this is off, people just type their name.</Txt>
        </Pressable>
        <Switch accessibilityLabel="Only people with a Google login can join" value={loginOnly} onValueChange={setLoginOnly} trackColor={{ false: '#76869A', true: c.action }} thumbColor="#fff" />
      </View>
      {!!error && <Problem>{error}</Problem>}
      <Button label={action} busy={busy} onPress={save} />
    </View>
  )
}
