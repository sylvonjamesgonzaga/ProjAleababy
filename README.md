# LoveBooth ♡ — Product Overview

LoveBooth is a browser-based photobooth and memory experience that combines a Korean-inspired photo booth, a private scrapbook for couples and groups, playful pixel-art games, personalized letters, and shared memories. Its next product direction is to expand the same experience into a public photobooth platform for event operators, party hosts, schools, organizations, friends, families, and creators.

## Product pillars

| Pillar | Purpose | Current status |
|---|---|---|
| Personal LoveBooth | Romantic experience, private couple/group spaces, scrapbook, letters, arcade and music | Existing implementation |
| Free Public Photobooth | Account-free camera sessions, responsive desktop/mobile booth, layouts, filters, frames, stickers and downloads | Core booth exists; additional layouts/date stamps are expansion requirements |
| Hosted Events | Organizer-managed events, shareable link/QR, account-free guest submissions, event gallery and event styling/schedule/layout controls | Requested expansion; backend/UI implementation must be verified |
| Spotlight | Opt-in community submissions, discoverable wall, featured photos and moderation | Requested expansion; backend/UI implementation must be verified |

**Compatibility rule:** the public/event/community expansion must be additive. Do not remove or redesign the existing romantic experience, private spaces, scrapbook, games, letters, music player, themes, animations, settings, or guided tour. Keep private-space data and storage separate from event/community data. Do not merge/deploy feature work to `main` without explicit approval.

## Existing feature inventory

- **Photobooth:** browser camera, front/back switching where supported, four-shot countdown session, upload fallback, strip and 2×2 grid layouts, filters, frame colors, stickers, caption, Canvas composition, PNG download, optional silent Live Moment clip.
- **Private spaces:** create/join couple or group spaces using an 8-character ID and shared password; persistent anonymous device identity; up to 6 devices in couple spaces and 12 in group spaces.
- **Private scrapbook:** shared memories, saved booth strips, Polaroid presentation, still images, optional motion clips, photo streak, private Storage and quota-aware uploads.
- **Personalization:** six editable love letters, customizable names, editable quiz (up to 20 questions), booth preferences.
- **Arcade:** pixel-art Flappy Dragon game and best-score persistence.
- **Music:** Music room, up to eight Spotify links, Spotify embed, optional local audio playback.
- **Experience:** responsive desktop/tablet/mobile UI, light/dark themes, accent palettes, sound effects, animations and guided tour.
- **Privacy model:** private Supabase Storage bucket, membership-scoped RLS, password verification in Edge Functions, server-side media validation and temporary signed URLs.

For the detailed inventory, actual-versus-roadmap status, source map, tech stack, architecture, constraints and Claude audit instructions, see **[LOVEBOOTH_PRODUCT_AND_CLAUDE_AUDIT.md](LOVEBOOTH_PRODUCT_AND_CLAUDE_AUDIT.md)**.

## Technology stack (current repository)

- **Frontend:** HTML5, CSS3, vanilla JavaScript (modern ES6+); no frontend framework/build system detected in the existing entrypoint.
- **Browser APIs:** MediaDevices/getUserMedia, MediaRecorder, Canvas 2D, Web Audio, localStorage, IndexedDB and browser file/download APIs.
- **Backend:** Supabase PostgreSQL, Supabase Auth (anonymous identities for existing private spaces), Supabase Storage, Row Level Security and Realtime.
- **Server-side functions:** Supabase Edge Functions using Deno and TypeScript (`spaces`, `media`).
- **Integrations:** Supabase JavaScript client v2 via CDN and Spotify iFrame/embed.
- **Hosting/source:** GitHub repository and GitHub Pages static hosting.
- **Languages/formats:** HTML, CSS, JavaScript, TypeScript, SQL, Markdown and SVG.

The requested Hosted Events and Spotlight features require new, separately scoped backend capabilities. Do not describe them as production-ready until the corresponding schema, authorization, uploads, moderation, tests and deployment are verified.

---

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
style.css                  Light/dark themes, desktop/tablet/mobile layouts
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
- Photos are uploaded only when you click a save/upload action. Videos and photos are limited to 14 MB each.
- Someone with the shared group password has access to its memories and can change its questions/letters; choose a strong password and share it carefully. For password changes, space-member removal, or recovering a full couple space, additional administrative controls must be implemented; this version does not claim to provide them.
- The frontend source has been syntax- and layout-tested locally, but **real Supabase group creation, RLS and cross-device access need testing with your own newly configured Supabase project before relying on privacy claims**.


## Dark mode contrast fix

This package includes a dark-mode contrast patch at the bottom of `style.css`. It corrects photobooth inputs, labels, camera-switch and upload controls, placeholders, and low-contrast text without changing the light theme or responsive breakpoints.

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
