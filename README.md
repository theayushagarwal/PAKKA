# Pakka

Sign-up lists for groups. One person makes a list and shares its link. Everyone adds their own name, at the same time if they like, and nobody's name gets overwritten.

"Pakka" is what you say in Hindi when something is confirmed.

**Live site:** https://pakka-lists.vercel.app

**Android app:** [download the APK](https://github.com/theayushagarwal/PAKKA/raw/android-app/Pakka-1.0.0.apk) (88 MB)

Built for CSI-VIT Round 2, App Development, Task 1. It is one Expo (React Native) app that runs on Android, iPhone and the web, so a shared link still works for someone who has not installed it.

## What it does

| CSI asked for | How it works here |
|---|---|
| Lists with an optional limit, shared by link | The link holds an 80-bit random code, so it cannot be guessed |
| Many people joining at once | Each join first locks that list's row in the database, so joins to one list happen one after another |
| Confirmed and waitlisted, never over the limit | The limit is checked inside that same lock |
| Live changes | The database announces "this list changed" and open phones fetch it. If the live connection drops, they check every 4 seconds |
| People change only their own entry | Every phone has its own secret key, and the database compares it on every change |
| No duplicates, even with repeated requests | The database allows one entry per phone and one per name in a list. A repeated Join returns the first entry |
| Free places go to the waitlist | Leaving and filling the place happen in one step, longest wait first |
| Export | WhatsApp text, CSV and PDF |

## Run it

You need Node 22.18 or newer. Nothing else, and no accounts.

```
npm install
cp .env.example .env
npm run server     # a local database; leave it running
npm run web        # in a second terminal, then open http://localhost:8081
```

Open the same list in a normal window and a private window to see two people at once.

To try it on a phone, use a real Supabase project (below), because a phone cannot reach your computer's `localhost`.

## Test it

```
npm test
```

The tests start a real Postgres and use it the way the app does. They include 200 people joining 30 places at once, 25 taps on Join from one phone, people joining and leaving together, and attempts to change someone else's entry.

## Put it online

1. Make a Supabase project. Open its SQL Editor, paste in `db/schema.sql` and run it.
2. Put the project's URL and publishable key in `.env`, and your web address in `EXPO_PUBLIC_SITE`.
3. For Google login, add a Google client in Supabase under Authentication, and allow `https://your-site/signed-in` and `pakka://signed-in` as redirect addresses. To make Google show your site's address instead of Supabase's, put the client's ID in `EXPO_PUBLIC_GOOGLE_CLIENT_ID` and add `https://your-site/signed-in` to that client's redirect addresses too. Everything else works without this step.
4. Web: import this repository in Vercel and add the same three settings.
5. Android: `npx eas-cli build -p android --profile preview` gives an APK to install. It needs a free Expo account. The settings it uses are in `eas.json`, so put your own there, and your own Expo project in `app.config.ts`. Until the site also serves `/.well-known/assetlinks.json` with that build's fingerprint, Android opens shared links in the browser, where they work the same.

## Choices worth knowing

- **Login is optional.** Asking a whole WhatsApp group to make accounts would stop people joining, so normally you just type a name. Each phone makes a random 256-bit key on first launch and keeps it in secure storage (browser storage on the web). The database stores only a hash of it.
- **What a Google login adds.** Your lists and entries move to your account, so they survive a new phone. Without it, a new phone is a new person, and an organiser who loses their phone loses control of their lists.
- **Fake names.** Without a login, someone with the link could use a script, or a second phone, to add extra names. For lists where that matters, the organiser can switch on "Only people with a Google login can join". The database checks this, not just the app. It does not stop someone who has several Google accounts.
- **Anyone with the link can read the names,** the same as a WhatsApp list.
- **The app cannot touch the tables.** Its public key can only call ten database functions, and each one checks who is asking.
- **Making the list shorter** is refused if it would take a place away from someone who already has one.

## Where things are

- `db/schema.sql`: all the rules
- `src/app`: the screens
- `src/lib/live.ts`: live updates
- `src/lib/export.ts`: the three export formats
- `tests`: the tests

Claude Code wrote much of the code.
