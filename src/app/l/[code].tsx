import { router, Stack, useLocalSearchParams } from 'expo-router'
import { useRef, useState } from 'react'
import { AccessibilityInfo, ActivityIndicator, FlatList, KeyboardAvoidingView, Platform, Pressable, StyleSheet, TextInput, View } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { Button, Confirm, Problem, Stamp, Txt } from '../../components/ui'
import { logIn, useAccount } from '../../lib/account'
import { api, says, type Entry, type List } from '../../lib/api'
import { useList } from '../../lib/live'
import { copy, inviteText, linkTo, listText, shareCsv, sharePdf, whatsapp } from '../../lib/share'
import { c, font } from '../../lib/theme'

type Row = { key: string } & ({ kind: 'name'; entry: Entry; no: number } | { kind: 'join'; no: number; wait: boolean } | { kind: 'blank'; no: number } | { kind: 'more'; count: number } | { kind: 'waitlist' })

/** The sheet, line by line: names, then your line, then the empty numbers, then the waitlist. */
function rowsOf(l: List, joinOnTop: boolean): Row[] {
  const yes = l.entries.filter((e) => e.status === 'confirmed'), wait = l.entries.filter((e) => e.status === 'waiting')
  const inIt = l.entries.some((e) => e.mine), canJoin = !inIt && !l.closed
  const full = l.slots !== null && yes.length >= l.slots
  const place: Row = full ? { key: 'join', kind: 'join', no: wait.length + 1, wait: true } : { key: 'join', kind: 'join', no: yes.length + 1, wait: false }
  const rows: Row[] = yes.map((entry, i) => ({ key: entry.id, kind: 'name', entry, no: i + 1 }))
  if (canJoin && !full && !joinOnTop) rows.push(place)
  if (l.slots !== null) {
    const from = yes.length + (canJoin && !full ? 1 : 0), left = l.slots - from, show = left <= 4 ? left : 3
    for (let i = 1; i <= show; i++) rows.push({ key: `blank${from + i}`, kind: 'blank', no: from + i })
    if (left > show) rows.push({ key: 'more', kind: 'more', count: left - show })
  }
  if (wait.length || (canJoin && full && !joinOnTop)) rows.push({ key: 'waitlist', kind: 'waitlist' })
  rows.push(...wait.map((entry, i): Row => ({ key: entry.id, kind: 'name', entry, no: i + 1 })))
  if (canJoin && full && !joinOnTop) rows.push(place)
  if (canJoin && joinOnTop) rows.unshift(place)
  return rows
}

export default function ListScreen() {
  const { code } = useLocalSearchParams<{ code: string }>()
  const email = useAccount()
  return <Sheet key={`${code} ${email ?? ''}`} code={code} loggedIn={!!email} /> // another list or another person starts afresh
}

function Sheet({ code, loggedIn }: { code: string; loggedIn: boolean }) {
  const sheet = useRef<FlatList<Row>>(null)
  const edge = useSafeAreaInsets()
  const { list, problem, refresh, run } = useList(code)
  const [name, setName] = useState('')
  const [editing, setEditing] = useState(false)
  const [managing, setManaging] = useState(false)
  const [busy, setBusy] = useState('')
  const [error, setError] = useState('')
  const [said, setSaid] = useState('')
  const [failedAt, setFailedAt] = useState('')
  // On a long list the line to write on comes first, so nobody has to scroll for it.
  // It stays put once someone taps it, so it cannot jump away while they type.
  const joinOnTop = useRef(false), writing = useRef(false)
  if (list && !writing.current && !name) joinOnTop.current = list.entries.length > 8

  async function act(what: string, work: () => Promise<unknown>, then?: () => void) {
    if (busy) return
    setBusy(what); setError('')
    try { await work(); then?.() } catch (e) { setError(says(e)); setFailedAt(what) } finally { setBusy('') }
  }
  function tell(text: string) { setSaid(text); AccessibilityInfo.announceForAccessibility(`${text === 'link' ? 'Link' : 'List'} copied`); setTimeout(() => setSaid(''), 2500) }

  if (!list) return (
    <View style={s.empty}>
      <Stack.Screen options={{ title: '' }} />
      {problem ? <><Problem>{problem.message}</Problem>
        {problem.code === 'no_list' ? <Button label="Go to your lists" onPress={() => router.dismissTo('/')} /> : <Button label="Try again" onPress={refresh} />}</>
        : <ActivityIndicator color={c.action} />}
    </View>
  )
  const me = list.entries.find((e) => e.mine), long = joinOnTop.current
  const yes = list.entries.filter((e) => e.status === 'confirmed').length, wait = list.entries.length - yes
  const place = me?.status === 'waiting' ? list.entries.filter((e) => e.status === 'waiting').findIndex((e) => e.mine) + 1 : 0
  const join = () => act('join', () => run(() => api.join(code, name)), () => setName(''))
  const rename = () => act('rename', () => run(() => api.rename(code, name)), () => { setEditing(false); setName('') })

  const input = (no: number, button: string, go: () => void, what: string) => (
    <View style={s.mine}>
    <View style={[s.row, s.mine]}>
      <Txt style={s.no}>{no}.</Txt>
      <TextInput accessibilityLabel="Your name" placeholder="Your name" placeholderTextColor={c.soft} value={name} onChangeText={setName}
        maxLength={60} autoCapitalize="words" autoComplete="name" autoCorrect={false} autoFocus={what === 'rename'} returnKeyType="done" onSubmitEditing={() => { if (name.trim()) go() }} style={s.write}
        onFocus={() => { writing.current = true }} onBlur={() => { writing.current = false }} />
      <Button label={button} says={button === 'Wait' ? 'Join the waitlist' : undefined} busy={busy === what} disabled={!name.trim()} onPress={go} />
    </View>
    {!!error && failedAt === what && <Problem>{error}</Problem>}
    </View>
  )
  function line({ item: r }: { item: Row }) {
    if (r.kind === 'waitlist') return <View style={s.divider}><Txt accessibilityRole="header" style={{ fontFamily: font.medium, color: c.wait }}>Waitlist</Txt></View>
    if (r.kind === 'more') return <View style={s.row}><Txt style={{ color: c.soft }}>and {r.count} more {r.count === 1 ? 'place' : 'places'}</Txt></View>
    if (r.kind === 'blank') return <View accessible accessibilityLabel={`Place ${r.no} is free`} style={s.row}><Txt style={[s.no, { color: c.soft }]}>{r.no}.</Txt></View>
    if (r.kind === 'join' && list!.loginOnly && !loggedIn) return (
      <View style={[s.row, s.mine, { flexWrap: 'wrap' }]}>
        <Txt style={{ flex: 1, minWidth: 170 }}>The organiser asks you to log in before you add your name.</Txt>
        <Button label="Log in with Google" busy={busy === 'login'} onPress={() => act('login', () => logIn(`/l/${code}`))} />
      </View>
    )
    if (r.kind === 'join') return input(r.no, r.wait ? 'Wait' : 'Join', join, 'join')
    const e = r.entry
    if (e.mine && editing && !long) return input(r.no, 'Save', rename, 'rename')
    return (
      <View style={[s.row, e.mine && s.mine]}>
        <Txt style={s.no}>{r.no}.</Txt>
        <Txt style={[s.name, e.mine && { fontFamily: font.medium }]}>{e.name}</Txt>
        {e.mine && !managing && <Stamp text={e.status === 'confirmed' ? 'Pakka' : `Waiting ${r.no}`} wait={e.status === 'waiting'} />}
        {managing && <Pressable accessibilityRole="button" accessibilityLabel={`Remove ${e.name}`} hitSlop={10} disabled={!!busy} accessibilityState={{ disabled: !!busy }}
          onPress={() => act(e.id, () => run(() => api.remove(code, e.id)))}><Txt style={{ color: c.bad, fontFamily: font.medium }}>{busy === e.id ? 'Removing' : 'Remove'}</Txt></Pressable>}
      </View>
    )
  }

  const standing = !me ? '' : me.status === 'confirmed' ? 'You have a place.' : place === 1 ? 'You are next. You get the first place that opens up.' : `You are number ${place} on the waitlist. You move up when someone leaves.`
  const toEnd = () => { sheet.current?.scrollToEnd(); setTimeout(() => sheet.current?.scrollToEnd(), 400) } // the second one catches rows drawn on the way
  const typing = failedAt === 'join' || failedAt === 'rename' // those errors show next to the box
  const top = (
    <View style={{ gap: 14, paddingBottom: 18 }}>
      <View style={{ gap: 4 }}>
        <Txt accessibilityRole="header" style={s.title}>{list.title}</Txt>
        {!!list.note && <Txt>{list.note}</Txt>}
        <Txt accessibilityLiveRegion="polite" style={{ color: c.soft }}>{list.slots ? `${yes} of ${list.slots} places taken` : `${yes} ${yes === 1 ? 'name' : 'names'}`}{wait ? `, ${wait} waiting` : ''}</Txt>
      </View>
      {list.closed && <View style={s.notice}><Txt style={{ color: c.wait }}>This list is closed to new names.</Txt></View>}
      {problem && <View style={s.notice}><Txt style={{ color: c.wait }}>You may be seeing an old copy. {problem.message}</Txt></View>}
      {!!error && !typing && <Problem>{error}</Problem>}
      {long && !!standing && !editing && <Txt style={{ fontFamily: font.medium }}>{standing}</Txt>}
      {long && me && editing && input(me.status === 'waiting' ? place : list.entries.indexOf(me) + 1, 'Save', rename, 'rename')}
      {long && <Button kind="quiet" label={list.owner ? 'Share, edit or export' : me ? 'Share, rename or leave' : 'Share this list'} onPress={toEnd} />}
    </View>
  )
  const bottom = (
    <View style={{ gap: 22, paddingTop: 22 }}>
      {me && !editing && (
        <View style={{ gap: 10 }}>
          <Txt>{standing}</Txt>
          <Button kind="quiet" label="Change my name" onPress={() => { setName(me.name); setEditing(true); setError(''); if (long) sheet.current?.scrollToOffset({ offset: 0 }) }} />
          <Confirm key={me.status} ask="Leave the list" yes="Leave" busy={busy === 'leave'} onYes={() => act('leave', () => run(() => api.leave(code)))}
            question={wait > (me.status === 'waiting' ? 1 : 0) ? 'Someone is waiting. If you come back later, you join the end of the line.' : 'Your name will be removed from the list.'} />
        </View>
      )}
      {editing && <Button kind="quiet" label="Keep my old name" onPress={() => { setEditing(false); setName('') }} />}
      {!list.closed && <View style={{ gap: 10 }}>
        <Txt accessibilityRole="header" style={s.h2}>Invite people</Txt>
        <Button label="Send on WhatsApp" onPress={() => act('send', () => whatsapp(inviteText(list)))} kind={me || list.owner ? 'main' : 'quiet'} />
        <Button kind="quiet" label={said === 'link' ? 'Link copied' : 'Copy link'} onPress={() => act('copy', () => copy(linkTo(code)), () => tell('link'))} />
      </View>}
      {list.owner && (
        <View style={{ gap: 10 }}>
          <Txt accessibilityRole="header" style={s.h2}>Organiser</Txt>
          <View style={s.pair}>
            <View style={s.half}><Button kind="quiet" label={managing ? 'Done' : 'Remove names'} disabled={!list.entries.length && !managing} onPress={() => setManaging(!managing)} /></View>
            <View style={s.half}><Button kind="quiet" label="Edit list" onPress={() => router.push(`/edit/${code}`)} /></View>
          </View>
          <Txt style={{ marginTop: 8 }}>Take the names with you</Txt>
          <Button kind="quiet" label={said === 'text' ? 'List copied' : 'Copy as WhatsApp text'} onPress={() => act('text', () => copy(listText(list)), () => tell('text'))} />
          <View style={s.pair}>
            <View style={s.half}><Button kind="quiet" label="CSV" busy={busy === 'csv'} onPress={() => act('csv', () => shareCsv(list))} /></View>
            <View style={s.half}><Button kind="quiet" label="PDF" busy={busy === 'pdf'} onPress={() => act('pdf', () => sharePdf(list))} /></View>
          </View>
        </View>
      )}
    </View>
  )
  return (
    <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined} keyboardVerticalOffset={90}>
      <Stack.Screen options={{ title: '' }} />
      <FlatList ref={sheet} data={rowsOf(list, joinOnTop.current)} keyExtractor={(r) => r.key} renderItem={line} ListHeaderComponent={top} ListFooterComponent={bottom}
        extraData={[name, editing, managing, busy, error, loggedIn, list.loginOnly]} keyboardShouldPersistTaps="handled" initialNumToRender={30}
        contentContainerStyle={{ padding: 20, paddingBottom: edge.bottom + 40, width: '100%', maxWidth: 560, alignSelf: 'center' }} />
    </KeyboardAvoidingView>
  )
}

const s = StyleSheet.create({
  empty: { flex: 1, justifyContent: 'center', padding: 24, gap: 14, width: '100%', maxWidth: 560, alignSelf: 'center' },
  title: { fontFamily: font.bold, fontSize: 30, lineHeight: 36, letterSpacing: -0.4 },
  h2: { fontFamily: font.medium, fontSize: 20 },
  row: { minHeight: 52, flexDirection: 'row', alignItems: 'center', gap: 10, backgroundColor: c.sheet, borderBottomWidth: 1, borderBottomColor: c.line, paddingHorizontal: 14, paddingVertical: 8 },
  mine: { backgroundColor: '#F1F6FF' },
  no: { minWidth: 30, fontVariant: ['tabular-nums'], color: c.soft },
  name: { flex: 1, fontSize: 18 },
  write: { flex: 1, minWidth: 0, minHeight: 46, fontFamily: font.text, fontSize: 18, color: c.ink, borderBottomWidth: 2, borderBottomColor: c.action, paddingVertical: 6 },
  divider: { paddingTop: 22, paddingBottom: 8 },
  notice: { backgroundColor: c.waitWash, borderRadius: 8, padding: 14 },
  pair: { flexDirection: 'row', gap: 10 },
  half: { flex: 1 },
})
