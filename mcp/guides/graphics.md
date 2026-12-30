# Motion graphics

## Ready ones

`add_clips` with `{"piece": {"id": "place", "title": "Old harbour", "sub": "May"}, "start": 4}`; `update_clips` with `{"id": "g…", "piece": {"title": "…"}}` changes only what is given, null puts a field back. Every piece works in every format, comes in by itself and goes out by itself: no fades needed. The person can change it in the window (Graphics), so prefer these to your own HTML.

- Few in a film, and one look: the same font and one accent colour in all of them. Not two at once.
- Words are the person's: names, places and numbers as they gave them, never guessed. Short.
- Leave room for captions: labels at the top when there are captions.
- grain, camcorder and cinema over a whole film make every picture of it a drawn one: the export takes several times as long. Say so, or put them only where they matter.

In brackets: what a field is when it is not given (of several: the first). * must be given.

{{pieces}}

## Your own

A clip of type `graphic` with `html`. The frame is the canvas, transparent.
- Sizes in `vw` / `vh`, so that it works in every format.
- Animate with CSS animations, `both` as fill mode; the timeline scrubs them. For anything else define `window.onFrame = (t, duration) => { … }` and set styles from `t`. No `setTimeout`, no `requestAnimationFrame`, no videos.
- Fonts that are there without loading: "Inter Variable", "Manrope Variable", "Roboto Condensed Variable", "Noto Serif Variable", "Commissioner Variable", "Literata Variable" (all with Greek).
- Greek text: put `lang="el"` on the element, so that `text-transform: uppercase` drops the accents as Greek capitals should.
- One idea per graphic, with room for captions.
- Graphics cannot fetch anything (a content security policy blocks requests). Pictures and web fonts by URL still load.
