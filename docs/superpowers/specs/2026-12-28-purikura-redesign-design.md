# LoveBooth sticker refresh

## Why
The owner asked for an updated look, better colour, motion and transitions, and a bug pass.
Halfway through they asked to keep the existing design and add to it, not replace it. The page
structure, fonts, copy and features stay; this is a layer on top.

## Direction (picked by the owner)
Purikura / Y2K photo stickers, with cinematic motion at a few moments and quiet everywhere else.

- **Colour.** Hot pink leads. Lilac and aqua sit about a third of the wheel away from it; lemon,
  the complement of lilac, is the spark. Each room has its own ground colour in light mode.
- **Dark.** One midnight-violet hue for all rooms, depth by lightness, soft pink lead, and one pastel
  accent per room. The first try gave each room its own dark ground; the owner disliked it.
- **Stickers.** One set of art (`stickers.js`) used on the home page, finished strips and confetti.

## Moments
| Moment | What happens |
|---|---|
| First visit in a session | Stickers slap onto the home page, once |
| Changing rooms | The next room opens as a circle from where you tapped |
| Taking a photo | Countdown pops, screen flashes, the shot lands in its slot |
| Strip finished | It feeds out of a printer slot, then can be decorated |
| Opening a letter | Flap lifts, paper rises out |
| Saving, finishing the quiz | One sticker burst |

`prefers-reduced-motion` turns all of it off.

## Not in scope
Database, Edge Functions, a framework or build step. Storage keys and page links are unchanged.
