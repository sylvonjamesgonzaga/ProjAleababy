# Six features for two people

Owner's request: build suggestions 1–6. All data stays inside one private space.

| Feature | Where | How it works |
|---|---|---|
| Time capsule letters | Letters | The text sits in its own table; the database refuses to return it before the date. The writer can reread it. No edits, so a date cannot be moved. |
| Long-distance booth | Photo booth | Both phones join a private realtime channel, see each other once a second, count down together and swap half-frames. No photo is stored until someone saves. |
| Reactions and comments | Scrapbook, photo view | Four sticker reactions, short comments. You can remove only your own. |
| Question of the day | Home | One question per Manila day, like the streak. Others' answers unlock after you answer, enforced by the database. One answer, no edits. |
| Install and reminder | Scrapbook | Web app manifest and service worker. An hourly job pushes only if today has no strip. The push carries no content. |
| Monthly recap | Scrapbook | Built on the device from photos and answers, printed or saved as PDF by the browser. |

## Choices
- **Real tables, not the shared settings JSON.** Every member can read that JSON, so a lock there would be for show.
- **Snapshots over the realtime channel, not video calling.** Video needs a paid relay server to work reliably on mobile data.
- **`lb_` prefix.** The Supabase project also hosts another app. Nothing outside LoveBooth is changed.
- Until the SQL is run, the new sections explain that a one-time database update is needed. Everything else works.
