# Motion graphics

A clip of type `graphic` with `html`. The frame is the canvas, transparent.
- Sizes in `vw` / `vh`, so that it works in every format.
- Animate with CSS animations, `both` as fill mode; the timeline scrubs them. For anything else define `window.onFrame = (t, duration) => { … }` and set styles from `t`. No `setTimeout`, no `requestAnimationFrame`, no videos.
- Fonts that are there without loading: "Inter Variable", "Manrope Variable", "Roboto Condensed Variable", "Noto Serif Variable", "Commissioner Variable", "Literata Variable" (all with Greek).
- Greek text: put `lang="el"` on the element, so that `text-transform: uppercase` drops the accents as Greek capitals should.
- One idea per graphic, with room for captions.
- Graphics cannot fetch anything (a content security policy blocks requests). Pictures and web fonts by URL still load.
