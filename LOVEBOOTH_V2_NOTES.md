# LoveBooth V2 — feedback implementation notes

This change is intentionally **frontend-only** and lives on the feature branch until the pull request is approved. The current GitHub Pages/live main branch and Supabase database are unchanged.

## What changed

1. **Light-mode clarity:** Replaced the low-contrast green privacy callout with readable lavender/plum colors; both modes use the same brand language.
2. **Color system:** Added three on-device palettes (Strawberry Blush, Dreamy Lavender, Warm Peach), compatible with dark/light toggle. Use ✿ in the desktop header or the phone menu.
3. **Mobile usability:** Navigation collapses earlier (1020px), uses two columns for six sections, and exposes tour/palette controls on phones.
4. **Subtle delight:** Floating placeholder art, hover/focus polish, little-heart reactions, and celebrations after quiz completion, memory upload, and saved photostrips. `prefers-reduced-motion` disables decorative movement.
5. **Personalization:** Palette selection persists in the current browser; the original private space personalization remains available and is organized into Personalize, Photobooth, and Letters tabs.
6. **Homepage cover Polaroids:** Members tap either Polaroid to select a photo. The existing `optimizePhotoForCloud` canvas compressor converts the picture to an image under **1 MB**, then the existing `LoveCloud.save()` / private Supabase `media` Edge Function enforces membership and the existing **100 MB shared-space quota**. Photos are stored as ordinary private memory records tagged `LoveBooth cover · left` and `LoveBooth cover · right`; the newest per slot is shown for that space, and the older ones stay in the gallery until manually removed. Nothing is embedded into public HTML, CSS, or JavaScript.
7. **First-visit tour:** An eleven-step contextual spotlight tour introduces the private-space setup, photo booth, arcade, scrapbook and streak, letters, music, and theme controls. It runs once per browser and can be replayed via ? / the mobile menu / the homepage CTA.
8. **Claude's usability feedback:** Home and scrapbook explain the first steps; the gallery appears before the add form; a prominent + Add button scrolls to the form; the empty state explains what to do without showing fake memories; settings are split into tabs; the mobile menu is less crowded.

## Storage/security notes

- No SQL migration, new storage bucket, insecure public file URLs, or client-side service-role credentials were added.
- Member privacy continues to be enforced on Supabase, not just in the browser.
- New cover photos consume the **same** space quota as existing scrapbook photos. Replacements are added as new memories; users can remove the previous upload if they want to free space.
- The photo upload rejects unsupported or >15 MB originals and requires successful under-1MB compression before the request.
- Palette and tour state are local to the device. Heart reactions are **visual only**, not shared between users.
- Media Signed URLs are provided by the existing private cloud client and are refreshed whenever `LoveCloud.refresh()` runs.

## Verification checklist for a reviewer

- [ ] On a clean browser, the tour opens, Back/Next/Skip/Finish work, and the ? control reopens it.
- [ ] In light and dark modes, the privacy callout, input labels, buttons, and tour content are readable.
- [ ] At 320, 375, 768, 1024, and desktop widths, navigation is usable and the page does not overflow horizontally.
- [ ] Upload each Polaroid while joined to a space. After reloading, both photos reappear only for that space.
- [ ] Sign out and check that private cover photos disappear from Home.
- [ ] Verify the uploaded cover appears in private Scrapbook and shared-space quota increases; confirm oversized/corrupt files are rejected.
- [ ] Switch between two private spaces and verify their covers do not mix.
- [ ] Verify + Add a memory focuses the existing add form and the gallery stays first at phone and desktop widths.
- [ ] Check Personalize / Photobooth / Letters tabs, saving and reloading settings.
- [ ] Complete a quiz and save a photostrip; check subtle celebrations and no animation with Reduce Motion enabled.
- [ ] Test music, camera permissions, private-space join/create, and photo removals for regressions.

**Verification status:** Static JS syntax and repository structure can be checked from the branch. Full upload/auth/camera behavior requires authenticated browser testing (real or test private space) and was not exercised by the source-level checks.

## Spotlight tour and camera updates (October 27, 2026)

- Replaced the explanatory tour modal with a **feature-anchored spotlight**. It navigates to the real target section, highlights the actual on-screen control, scrolls it into view, and positions Next / Back / Skip controls around it. The 11 steps cover welcome, cover Polaroids, private spaces, camera, games, gallery, add-a-memory, settings, letters, music, and themes.
- The tour is shown once per browser under `lovebooth-tour-seen-v3`; it can be replayed using the ? control or mobile menu, and closed with Escape.
- The user's earlier Edu Focus MP4 could not be retrieved in this conversation, so the spotlight implements the requested interaction pattern rather than claiming exact frame-by-frame replication.
- Camera start now checks secure context and embedding camera policy, reports useful errors for denied permission, missing/busy cameras, and unsupported conditions, tries an unconstrained video stream when facing-mode constraints are unavailable, and invalidates in-flight permission requests when navigating away.
- Camera still **requires a secure context** (e.g. HTTPS or http://localhost). A phone opening `http://192.168.x.x:5500` on the same LAN will generally not be allowed camera access because this is not considered a secure context.
- Camera uses the existing user-triggered button and stops all tracks when leaving the photobooth; no automatic device activation or public uploads were introduced.

### Camera manual test procedure

1. Open LoveBooth V2 on **HTTPS** or localhost, preferably as a full browser tab rather than in an iframe.
2. Visit `#studio`, tap **Turn camera on**, and grant permission if prompted.
3. Verify live preview. Switch front/back camera and take four photos.
4. Deny camera permission and confirm a specific actionable message appears (instead of a generic failure).
5. Turn camera on, navigate to another page while permission is still pending, and verify that a late response does not restart the camera after leaving.
6. Test phone Safari and Chrome Android via an HTTPS preview; local-network plain HTTP is not sufficient.
