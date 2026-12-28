# LoveBooth ♡ — Private Spaces Edition (v3)

**Make a couple or group space, share only its 8-character ID and shared password, and stay signed in on your own device.** Photos, streak, customized love letters, quiz, and photobooth defaults live in the selected private space. Supports desktops, phones, and tablets. Flappy Dragon, dark mode, sound effects, still photos and Live Moment continue from v2.

## Privacy and important differences from v2

- **This is a NEW Supabase database schema**, not an automatic migration from LoveBooth v2 or Mind Gym. Use a **new** Supabase project or do a separately planned migration.
- V3 has **removed all 14 personal photos from the public website files**, so they will not leak via GitHub Pages. After creating a space, upload your existing photos *privately* from your phones into its scrapbook. The photos are still in your earlier V2 archive if needed. Do not put those images back under `assets/` when deploying publicly.
- Static website HTML/CSS/JS are public; private images and personalized messages are stored only in Supabase with group-based Row Level Security (RLS) and a **private** Storage bucket. Signed media URLs are temporary but can be shared by anyone who possesses the link until expiry.
- All members of a space share its password. The password is **not** a Supabase account password; an Edge Function checks it securely. Each browser receives a different anonymous Supabase Auth identity, which stays signed in on that device. Never put a group password or service key into source code.
- With the current design, **couple spaces allow 6 device identities** (for example two phones + tablets/laptops) and friend-group spaces 12. Anyone holding the ID and password can join until full. For a stricter two-person identity guarantee, add named invitations or passkeys later.
- Clearing browser/site data, signing out, or changing device requires entering the space ID and password again. Persistent sign-in lasts as long as Supabase's token-refresh and session policies permit; it's not an unconditional lifetime login.
- Anonymous sign-ins can be abused to create unwanted accounts. Before wide public launch, enable Supabase Auth CAPTCHA, rate limiting, and monitor usage/storage. The Edge Function also applies a limited per-identity wrong-password attempt counter.

## Step 1 — New Supabase project

1. Visit https://supabase.com/dashboard and create a **separate project** for LoveBooth Spaces.
2. Open **SQL Editor** → **New query** and execute `supabase-spaces.sql` **once**.
3. In **Authentication → Providers → Anonymous Sign-Ins**, **enable** anonymous sign-ins. The exact menu wording may differ between dashboard versions.
4. Confirm Table Editor lists `spaces`, `space_members`, `space_settings`, `memories`, and `space_login_attempts` and Storage lists the **PRIVATE** `lovebooth-spaces` bucket.

## Step 2 — Deploy the password-checking Edge Function

**Required.** Creating/joining a private group cannot be implemented securely in public HTML/JS alone.

Install the Supabase CLI following https://supabase.com/docs/guides/local-development/cli/getting-started . Then, in this website folder:

```bash
supabase login
supabase link --project-ref YOUR_SUPABASE_PROJECT_REF
supabase functions deploy spaces
```

Deploy with **JWT verification enabled** (the normal/default setting). **Do not** use `--no-verify-jwt`. The function source lives at `supabase/functions/spaces/index.ts`. Your project supplies `SUPABASE_URL`, `SUPABASE_ANON_KEY`, and `SUPABASE_SERVICE_ROLE_KEY` automatically to Edge Functions on hosted Supabase; do not copy any of them to GitHub/browser code.

The function checks an authenticated Supabase session, hashes the group password with PBKDF2-SHA256 (220,000 iterations and a random salt), and accepts `create` / `join` actions. It adds the requesting device to `space_members` only after the correct password. Wrong-password attempts are limited per device identity.

## Step 2b — Together features (question of the day, time capsules, comments, long-distance booth, recap)

1. Open **SQL Editor** → **New query**, paste all of `supabase-together.sql` and run it **once**. It only adds tables whose names start with `lb_`; it does not change existing spaces, photos or settings.
2. Reload the site. Until this has run, the new sections say that a database update is needed and everything else keeps working.

What the database enforces, not just the page:

- A time capsule's words cannot be read before their date, except by the device that wrote them. Nobody can edit a capsule or move its date.
- You cannot read another person's answer for today until you have answered. Older days open for everyone in the space.
- Reactions, comments and answers are visible only inside their space. You can remove only your own comments and reactions.
- The long-distance booth uses a private realtime channel that only members of the space can join. Its pictures are sent between the two phones and are not stored until someone saves the strip.

Each device is asked once whose it is, because sign-ins are anonymous. That name is a label, not proof of identity.

### Reminders (optional)

The streak reminder needs a server to send it, so it has two more steps:

1. Run `supabase functions deploy remind --no-verify-jwt`. The function makes its own signing key on first use and keeps it in a table browsers cannot read.
2. In **Database → Extensions** enable `pg_cron` and `pg_net`, then run `supabase-reminders.sql`. If you use your own project, change the address inside it first.

At the chosen hour, a phone is nudged only if its space has no photo strip that day (Manila time, like the streak). On iPhone, reminders work only after LoveBooth is added to the home screen (iOS 16.4 or newer). The push itself is empty, so nothing private passes through Apple, Google or Mozilla.

### Install and offline

`manifest.webmanifest`, `icons/` and `sw.js` make the site installable. The service worker always tries the network first, so updates show up straight away, and it never stores private photos.

## Step 3 — Connect the static website to Supabase

Open `supabase-config.js`, then replace only the **Project URL** and **Publishable Key** (`sb_publishable_...`) placeholders. The key is deliberately public and safe with RLS. Do not use an `sb_secret_...` or service-role key here.

## Step 4 — Publish to GitHub Pages

Create a **new GitHub repository**, e.g. `LoveBooth-Spaces`, and upload the contents of this folder. In GitHub **Settings → Pages**, choose **Deploy from a branch → main → /(root)** and save. Your website will be at something like `https://YOUR_USERNAME.github.io/LoveBooth-Spaces/` after GitHub Pages has published it.

**The function files are deployment source only** and are not executed by GitHub Pages. Supabase hosts that Edge Function separately.

## Step 5 — Create a couple space and invite your partner

1. Open your published website → **Scrapbook** → **Create a space**.
2. Choose a name, `Couple` or `Group`, and a **shared password of at least 10 characters**.
3. Click **Create our little world**. The server generates an 8-character space ID.
4. Tap **Copy invite** and send the ID to your partner. **Send the password privately in a different message**, not publicly.
5. Your partner opens the same website on another phone → **Join a space** → enters the ID and password. They can now see/upload the same private photos, streak and settings.
6. Each browser stays signed in automatically using Supabase Auth's persisted session. It can also join other spaces, then switch using the space selector without typing the password each day.
7. Click **Customize** to edit your names, letter titles/texts, and photobooth preferences; use **Love Arcade → Customize quiz** for questions.

## Step 6 — Verify no cross-group leakage

- Create **Space A**, upload a test photo, set a special quiz, save a booth strip and observe streak = 1 on that day.
- Join **Space A** on a second browser/device; the same items should appear.
- Create **Space B** with different password on a third browser. Its gallery, streak, messages and quiz should **NOT** contain anything from A.
- Open the Storage `lovebooth-spaces` bucket in Supabase; files are under `space_id/user_id/file`. This bucket must stay private. Use a browser signed in only to B to test that it cannot access A via Supabase queries.

## Developer file map

```text
index.html                 Static responsive UI with create/join/switch space controls
style.css                  Base layout, light/dark themes, responsive rules
lovebooth-v2.css           V2 additions: tour, tabs, cover photos, flavors
stickers.css               Room colours, stickers, printer, letters, page transitions
together.js / together.css The six shared features: question, capsules, comments, far booth, reminders, recap
sw.js / manifest / icons/  Install on a phone, offline start, reminder notification
dark.css                   The whole dark palette in one place (loads after everything)
glass.css                  Liquid glass look
a11y.css / mobile.js       Bottom tab bar, phone layout, tap sizes, keyboard helpers
stickers.js                Sticker art plus drag-and-drop, shared by home page, strips and confetti
lovebooth-v2.js            Tour, flavors, cover photos, hearts, home page stickers
music.js                   Mini record player
app.js                     Photobooth, Live Moment, arcade, editable letters and quizzes
config.js                  Generic public defaults only — no private couple photos
cloud.js                   Persistent anonymous Supabase sessions and scoped CRUD
supabase-config.js         Public Project URL + publishable key
supabase-spaces.sql        Fresh multi-tenant DB, RLS, private Storage policies
supabase/functions/spaces/index.ts  Server-side create/join with password checking
README.md                  This guide
```

## Limits and safety

- Supabase is **required** for shared groups, storage, and cross-device streaks. Without it, the website's camera/download/game can still work, but group creation and sharing do not.
- Live Moment creates a still photo + a short replayable clip, not Apple's native Live Photo file format. Mobile camera access requires HTTPS or localhost and camera permission.
- Photos are uploaded only when you click a save/upload action. Photos are compressed to under 1 MB and Live moment clips are limited to 4 MB.
- Someone with the shared group password has access to its memories and can change its questions/letters; choose a strong password and share it carefully. For password changes, space-member removal, or recovering a full couple space, additional administrative controls must be implemented; this version does not claim to provide them.
- The frontend source has been syntax- and layout-tested locally, but **real Supabase group creation, RLS and cross-device access need testing with your own newly configured Supabase project before relying on privacy claims**.


## Stickers and motion

- After a strip prints, tap a sticker to add it, then drag it. Smaller, Bigger, Turn and Remove work on
  the selected one. Keyboard: arrows move, `+`/`-` resize, `R` turns, Delete removes.
- Home page stickers can be dragged too; their positions stay on that device.
- **Together since** in Customize (or `anniversaryDate` in `config.js`) shows a days-together count on the home page.
- People who turn on *reduce motion* on their device get no animations.
- After editing a CSS or JS file, raise its `?v=` number in `index.html` so phones load the new copy.

## Dark mode

Every visit opens in dark mode. The header switch changes to light until that tab is closed.

`dark.css` owns every dark colour. All grounds and panels share one midnight-violet hue and get lighter
as they come forward; pink leads, and each room adds one pastel accent. To adjust it, change the `--d-*`,
`--lead` and `--room` values at the top of that file.

## Phones and accessibility

- At 1020px wide or less, every room is in the bar at the bottom of the screen.
- At 820px or less, `mobile.js` puts the camera first in the booth and the photos first in the scrapbook.
- Keep text at 12px or more and anything tappable at about 44px.

## ♫ Mini vinyl music player (private beta)

The Music room lets members save up to eight Spotify track, playlist or album URLs per
private space. Optional song title and artist labels are saved in Supabase
`space_settings.booth_preferences.music_links`; no music files are uploaded to Supabase.

- Clicking **Listen** shows a floating pink/violet mini record player outside the
  hash-routed page content, so navigating between LoveBooth pages does not recreate it.
- The disc spins when playback is active; the mini **Play/Pause** button uses
  Spotify's official iFrame API. If browser autoplay restrictions prevent playback,
  users may have to tap Play directly in the Spotify embed.
- **Spotify volume cannot be adjusted by a third-party embedded widget.**
  The mini volume slider is disabled for Spotify; control Spotify's audio through
  Spotify's own UI, where available, or your device volume.
- The Music room also accepts an **audio file from your device** (MP3, M4A, etc.).
  Its volume slider works with that local browser audio playback, but the file is
  never shared, uploaded, or persisted beyond the current browser session.
- Mobile browser background playback is controlled by the browser and OS;
  switching away from the tab or locking the phone may pause embedded content.
- Close stops playback and releases the temporary local audio object URL.
- Spotify may restrict playback depending on device, region and account state.
