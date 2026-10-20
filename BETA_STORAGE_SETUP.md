# LoveBooth V3 — Private Beta Storage Upgrade

This is a staged backend/frontend update for the existing LoveBooth Supabase project.
**Do not merge this branch before the SQL migration AND the `media` Edge Function are deployed.**
The current `spaces` login Edge Function remains unchanged.

## What changes

- Scrapbook photos and photobooth strips are resized to at most 1440 px on the longest edge, with WebP where available and JPEG fallback, targeting **1 MiB or less** per cloud photo.
- Photobooth PNG download remains full-quality and local; only cloud uploads are compressed.
- A Live Moment clip is saved only when at most 4 MiB; larger clips are skipped rather than blocking the still photograph.
- Server-only `media` function handles photo upload and deletion; browsers cannot write directly to the private bucket or `memories` table after migration.
- Each couple/group space has a **100 MiB total** quota, shared across its devices.
- Atomic Postgres reservations prevent two simultaneous uploads from exceeding the quota. Upload errors release reservations only after uploaded files were removed.
- Scrapbook displays stored bytes and available quota. Other features remain unchanged.

## SAFE INSTALL ORDER (same Supabase project as LoveBooth V3)

1. **Make a database backup** and verify the current bucket `lovebooth-spaces` is PRIVATE. DO NOT run the original `supabase-spaces.sql` again.
2. Check **Table Editor → memories** and **Storage → lovebooth-spaces**. The migration intentionally **stops if either contains media**, because existing bytes need an accurate backfill. If it stops, leave your data untouched and arrange a backfill before continuing.
3. In the **Supabase SQL Editor**, run `supabase-beta-storage-migration.sql` once. A successful query ends with `COMMIT`.
4. Go to **Supabase Edge Functions → Deploy new function → Via Editor**, name it exactly `media` and paste the entire contents of `supabase/functions/media/index.ts`. Deploy and keep **Verify JWT with legacy secret** ON for this V3 setup. This function uses Supabase's built-in server environment vars; never add a secret key to frontend code.
5. **Only after steps 3–4 succeed**, merge this branch into `main` and wait for GitHub Pages to update. No new `supabase-config.js` values are needed.
6. On the live site, join a space, upload a large picture and a photobooth strip, refresh the page, and confirm the quota meter changes.
7. Test a second device in the same space, then a different test space: the second space must not be able to see the first one's pictures. Also test deletion and failure when the quota is exhausted.

## Backend checks

- `public.spaces`: new `quota_bytes`, `quota_used_bytes`, `quota_reserved_bytes`.
- `public.memories`: new `stored_bytes`.
- `public.media_reservations`: in-progress upload reservations. No public read/write grants.
- `lb_reserve_media`, `lb_commit_media`, `lb_release_media`, `lb_delete_media`: execute permission **service_role only**. RLS still protects reads.
- The old authenticated policies allowing direct `storage.objects` INSERT/DELETE and `memories` INSERT/DELETE are removed; server code becomes the only write path.

## Maintenance notes

- If an Edge Function is interrupted after writing media to Storage but before committing or cleaning up, the reserved bytes can remain locked. This is **deliberately conservative**: do not manually reset quotas until you check for orphaned files.
- Space quotas are set at **100 MiB**, not an additional 100 MiB for each member.
- Video clips are not transcoded: browser-created clips >4 MiB are omitted from cloud storage.
- The frontend has a 15 MiB source-photo input guard; compressed cloud images are <=1 MiB.
- Supabase organization-wide storage allowance still applies. Monitor organization usage regularly.
- If you revert the frontend before/after migration, uploads on the legacy frontend will no longer work until the quota service is reinstated. Keep backend migration and frontend deployments coordinated.
- Supabase Storage's default per-bucket max file remains 14 MiB; the new Edge Function imposes lower per-type limits.

## Optional testing without publishing

Run the new website locally with VS Code Live Server **only after** the SQL and `media` function are deployed. Do not use `file://` URLs. The currently deployed Github Pages site stays functional until the backend switches writes; once SQL runs, legacy client-side writes fail until the new website is deployed.

## Files included

- `app.js` — image optimization
- `cloud.js` — media functions + quota reads
- `index.html` — storage meter markup
- `style.css` — meter styling
- `supabase-beta-storage-migration.sql` — **run once in Supabase SQL Editor**
- `supabase/functions/media/index.ts` — **deploy as Edge Function named media**
