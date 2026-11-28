# LoveBooth — Product Overview, Technical Inventory & Claude Audit Brief

> Purpose: authoritative handoff for an independent technical/product/security audit. This document separates what is present in the repository from the proposed public-platform expansion. Do not treat roadmap items as implemented features.

## 1. Product identity

**LoveBooth** is a browser-based photobooth and memory experience. Its original identity combines a Korean-inspired photo booth, a private romantic scrapbook, playful pixel-art arcade experiences, personalized letters, and a shared private space for couples or friend groups.

The product is expanding toward a broader photobooth platform without removing or redesigning the original experience:

1. **Personal LoveBooth** — the original intimate, romantic experience and private spaces.
2. **Free Public Photobooth** — an account-free camera experience for anyone who wants to create and download photo strips.
3. **Hosted Events** — event hosts configure a booth and share a link/QR; guests participate without accounts.
4. **Spotlight** — a community wall for user-submitted, moderated and featured photo strips.

The intended positioning is not “a wedding-only booth” or “a couples-only website.” It should work for couples, friends, families, creators, schools, organizations, party hosts, and on-call photobooth operators.

## 2. Who LoveBooth is for

- On-call and event photobooth operators who want an extra creative layer for guests.
- Party hosts and organizers running birthdays, weddings, reunions, and small events.
- Schools and organizations that need one shared booth link or QR code.
- Friends, families, and creators who want to make, save, and share photo strips.
- Couples and private groups who want a personal scrapbook and shared memories.

## 3. Existing product — features found in the current codebase

The following inventory describes the current repository, not a claim that every item has been production-tested against every browser/device.

### 3.1 Browser photobooth

- Browser camera access using `navigator.mediaDevices.getUserMedia`.
- Front/back camera switching when the device/browser supports it.
- Four-frame photo session with configurable countdown.
- Upload up to four local images when camera access is unavailable.
- Current layouts: classic four-photo strip and square 2×2 grid.
- Camera filters: natural, rosy, vintage, monochrome, dreamy.
- Frame themes: strawberry/pink, lilac, cream, pixel.
- Sticker choices: hearts, stars, bows, none.
- Optional caption.
- Canvas-based image composition and PNG download.
- Optional Live Moment capture using `MediaRecorder` where supported; exports a still plus a short silent clip, not Apple's native Live Photo format.
- Camera permission/error handling and camera cleanup on navigation/page exit.
- Camera access requires HTTPS or localhost and browser permission.

**Important distinction:** the existing booth is usable without creating a private space for capture and download. Saving a strip into the shared private scrapbook requires an active private space.

### 3.2 Private Spaces (V3)

- Create a couple space or friend-group space.
- Join using an 8-character space code and shared password.
- Switch between spaces available to the current browser identity.
- Anonymous Supabase Auth identity persisted per browser/device.
- Couple spaces currently allow up to 6 device identities; group spaces up to 12.
- Space settings include names, letters, quiz questions, and booth preferences.
- Shared scrapbook/gallery and photo streak.
- Private Supabase Storage bucket: `lovebooth-spaces`.
- Group-based Row Level Security policies.
- Password checking and membership creation happen in a Supabase Edge Function, not in public browser code.
- Password hashes use PBKDF2-SHA256 with 220,000 iterations and per-space random salt.
- The browser does not receive the service-role key or password hashes.

### 3.3 Scrapbook and media

- Private memories and saved photobooth strips.
- Polaroid-style presentation and photo captions/details.
- Still images and optional Live Moment video.
- Browser-side image optimization before upload.
- Server-side upload validation and storage handling.
- Existing space quota design: 100 MB per space.
- Current media function enforces compressed image uploads up to 1 MiB and motion uploads up to 4 MiB; the function also validates file signatures/MIME types.
- Upload and delete operations are handled by the `media` Edge Function.
- Signed URLs are temporary; private bucket access is governed by membership policies.

### 3.4 Personal and playful experiences

- Six editable/personalized love letters.
- Editable quiz questions (up to 20).
- Pixel-art Flappy Dragon game and best-score persistence.
- Photo streak.
- Light/dark theme.
- Accent palette changes.
- Sound effects using Web Audio.
- Music room with up to eight Spotify track/album/playlist links.
- Spotify iFrame playback; Spotify embed volume is controlled by Spotify/device UI, not by a custom third-party volume slider.
- Optional local audio playback for the current browser session; local audio is not uploaded/shared.
- Guided feature tour; V2 notes specify a delayed start (about 10 seconds) and 11 steps.
- Responsive desktop, tablet, and mobile layouts.

## 4. Requested platform expansion — scope, not yet verified as implemented

These are the requested product requirements for the next release. Claude must inspect the code and label each one as implemented, partially implemented, UI-only, backend-required, or not implemented.

### 4.1 Free Public Photobooth

User-facing requirements:
- Open a live camera booth in the browser with no app, account, or sign-in prompt.
- Detect device capabilities and adapt the booth experience for desktop and mobile.
- Support front/back cameras where available.
- Provide multiple output layouts: classic strips, grids, Polaroid, and additional layouts where practical.
- Multi-frame sessions with countdown.
- Camera filters, frame colors, stickers, and date stamps.
- Download the finished output to save or share.
- Communicate that output quality depends on the user's camera/device.
- Preserve the current four-shot booth, controls, visual identity, and download flow; additions must not regress existing options.

Current gap to verify: current code exposes strip/grid, filters, frame choices, stickers, countdown and caption. A distinct Polaroid layout, date-stamp control, and broader layout catalogue are not confirmed by the current HTML inventory.

### 4.2 Hosted Events

Organizer requirements:
- Authenticated organizer creates and manages an event.
- Set event name, visual appearance/branding, welcome message, schedule/start/end time, and allowed booth layouts.
- Generate a shareable event URL and QR code.
- Organizer can view one event gallery and manage submissions.

Guest requirements:
- Guest opens event link/QR on their own phone.
- Guest does not create an account or complete a visible sign-in flow.
- Guest uses the booth and submits a finished strip to that event.
- Event submissions appear in one event gallery, subject to event settings/moderation.

Engineering/security requirements:
- Organizer ownership must be enforced server-side.
- Do not treat an anonymous guest identity as a verified organizer account.
- Guest upload authorization must be scoped to a valid, active event.
- Validate upload size, content type and file signature on the server.
- Add rate limits and abuse controls.
- Event visibility, schedule boundaries, allowed layouts and upload permissions must be enforced by the backend, not only hidden/disabled UI controls.
- Do not weaken existing private-space RLS or make the existing private bucket public.

### 4.3 Spotlight community

- User can explicitly submit a finished strip to Spotlight.
- Spotlight displays approved community submissions and editorially featured photos.
- Browse/discover community work.
- Submission must be opt-in; private scrapbook memories must never be copied to Spotlight automatically.
- Use pending/approved/rejected moderation states.
- Provide report/remove/moderation workflow and abuse/rate controls.
- Public reads must expose approved content only.
- Keep original uploads private until they pass moderation; avoid public write access to storage.
- Provide clear privacy/consent copy, especially for images of guests/minors and event photography.
- Confirm deletion/retention behavior and how a submitter can request removal.

## 5. Verified repository and deployment context

- GitHub repository: `sylvonjamesgonzaga/ProjAleababy`.
- Production URL: `https://sylvonjamesgonzaga.github.io/ProjAleababy/`.
- Production branch: `main`.
- Current source branch for this expansion: `feature/lovebooth-public-events-spotlight`.
- At the start of this work, that feature branch was identical to `main`; it did not already contain the requested implementation.
- GitHub Pages serves the static frontend. It does not execute Supabase Edge Functions.
- Supabase project reference in the current public browser config: `uitttmylxznpzztiaqon` (project name shown in the connected Supabase account: `projAlea`; region: `ap-northeast-1`).
- Connected project currently lists two active Edge Functions: `spaces` and `media`, both with JWT verification enabled.
- Database table inspection timed out during this audit preparation; do not infer the full live schema from SQL files alone.
- Do not merge this feature branch into `main`, publish to GitHub Pages, or change Supabase production schema/functions without a separate explicit approval and verification.

## 6. Current technology stack (verified from repository)

### Frontend
- HTML5 — static page structure and accessible controls.
- CSS3 — custom styles, responsive breakpoints, light/dark themes, and animation.
- Vanilla JavaScript (modern ES6+) — application logic; no React, Vue, Angular, Next.js, or frontend framework detected in the current entrypoint.
- Browser APIs:
  - MediaDevices / `getUserMedia` for camera access.
  - MediaRecorder for optional motion clips.
  - Canvas 2D for photo processing and strip composition.
  - Web Audio API for sound effects.
  - localStorage for browser preferences/session-adjacent UI state.
  - IndexedDB for local memory fallback/storage (verify exact usage during code audit).
  - File, Blob, URL/Object URL, and download APIs.
- Supabase JavaScript client v2 loaded from jsDelivr CDN.
- Spotify iFrame API / embed for optional Spotify playback.
- No frontend build pipeline or package manager is required by the current static site; verify whether any new tooling is introduced on the feature branch.

### Backend / platform
- Supabase PostgreSQL.
- Supabase Auth, currently using anonymous sign-in for private-space device identities.
- Supabase Storage with a private bucket for existing space media.
- Supabase Edge Functions running Deno/TypeScript:
  - `spaces`: create/join private spaces and verify shared passwords.
  - `media`: validate and upload/delete private-space media.
- PostgreSQL Row Level Security (RLS), SQL schema/policies, and database RPC used by media cleanup.
- Supabase Realtime subscriptions for private-space memory/settings updates.
- GitHub repository for source control.
- GitHub Pages for static hosting.

### Languages and formats in the repository
- HTML, CSS, JavaScript, TypeScript (Supabase Edge Functions), SQL, Markdown, and SVG.
- Do not describe this project as a React/Next.js app or claim a Node/Express backend unless new verified code actually adds those technologies.

## 7. Existing source map

- `index.html` — main static UI, navigation, pages, and booth controls.
- `style.css` — core site styles and responsive layout.
- `lovebooth-v2.css` — V2 visual/feature additions and responsive fixes.
- `app.js` — camera booth, canvas rendering, local memories, arcade, letters, quiz and related app behavior.
- `lovebooth-v2.js` — V2 private scrapbook, space UI, tour and feature additions.
- `cloud.js` — private-space Supabase client/session, memberships, storage, settings and realtime.
- `music.js` — Music room and mini vinyl player.
- `config.js` — public, generic personalization defaults; must not contain private photos, passwords or secrets.
- `supabase-config.js` — Supabase project URL and publishable browser key only.
- `supabase-spaces.sql` — V3 private-space schema, grants, RLS and private Storage policies.
- `supabase/functions/spaces/index.ts` — secure create/join Edge Function.
- `supabase/functions/media/index.ts` — private media upload/delete Edge Function.
- `README.md`, `LOVEBOOTH_V2_NOTES.md`, `BETA_STORAGE_SETUP.md` — project and setup documentation.

## 8. Non-negotiable compatibility constraints

1. Add features; do not replace the existing LoveBooth experience.
2. Preserve the current romantic visual identity, navigation, scrapbook, private spaces, letters, arcade, games, music player, themes, tour and camera behavior.
3. Preserve existing database tables, RLS, Storage bucket privacy, Edge Functions and current private-space data.
4. New public/event data must be isolated from private couple/group data.
5. Never make the existing `lovebooth-spaces` bucket public.
6. Never put Supabase service-role/secret keys, organizer passwords, or private credentials in frontend files or Git.
7. Do not silently claim that an item is functional just because a card/button/form exists.
8. Keep new features opt-in and clearly separated from personal/private scrapbook content.
9. Maintain mobile Safari/iOS and Android compatibility; camera access requires HTTPS and browser permission.
10. Do not merge/deploy to `main` or change the connected Supabase production project without explicit approval.

## 9. Supabase platform notes relevant to the audit

- Supabase changelog lists a breaking change: public-schema tables are no longer automatically exposed through the Data API (enforced for all projects from 2026-10-30). Any new tables must be deliberately exposed/granted as required, with RLS enabled and tested.
- Supabase CLI v3 is local-first and asks before hosted changes; do not assume old CLI commands behave identically.
- Keep service-role/secret keys server-side only.
- `TO authenticated` alone is not authorization; every policy needs ownership/membership predicates.
- Review RLS for SELECT/INSERT/UPDATE/DELETE, storage policies, upload limits, rate limiting, anonymous abuse, event host ownership, and public moderation reads.
- A public community gallery must not allow anonymous direct writes to approved content.

## 10. Claude audit request

Please perform a read-only, evidence-based audit of the current repository and this product brief.

### Deliverables
1. **Repository map:** explain each file and the real runtime entrypoints.
2. **Feature inventory:** classify every feature as implemented, partially implemented, UI-only, backend-required, broken, or roadmap-only. Cite exact files/functions/selectors.
3. **Architecture review:** explain the browser flow, Supabase Auth, database, RLS, Storage, Edge Functions, Realtime and GitHub Pages deployment.
4. **Security review:** inspect RLS policies, anonymous auth, Edge Function authorization, service-role handling, upload validation, storage paths, signed URLs, rate limits, event isolation, Spotlight moderation, abuse/privacy risks.
5. **Compatibility review:** mobile Safari/iOS, Android Chrome, desktop browsers, camera permission, MediaRecorder support, responsive behavior, accessibility and reduced motion.
6. **Reliability review:** identify race conditions, error paths, stale state, missing tests, unhandled promises, storage cleanup edge cases and deployment/cache concerns.
7. **Expansion design:** propose an additive implementation plan for Free Public Photobooth, Hosted Events and Spotlight. Reuse existing camera/rendering code where safe; do not fork or duplicate the booth without a clear reason.
8. **Data model proposal:** specify tables, indexes, constraints, RLS policies, storage buckets and Edge Function actions. Keep event/community data separate from private spaces.
9. **Test plan:** include unit/static checks, browser tests, camera/device tests, anonymous guest tests, organizer authorization tests, RLS cross-tenant tests, upload abuse tests and moderation tests.
10. **Prioritized findings:** severity, evidence, impact, recommended fix and effort.

### Audit rules
- Do not edit files, push commits, merge branches, deploy, or mutate the Supabase project during the audit.
- Do not assume roadmap features are already implemented.
- Do not claim full privacy/security without testing the live policies.
- Identify any mismatch between this brief and the actual code.
- Recommend the smallest safe additive changes first.
- Preserve the existing UI and behavior; no redesign.
- Report uncertainty explicitly.

---
*Prepared for a technical/product/security audit. The repository and live backend are the sources of truth; this document is a map, not proof that every behavior works in production.*
