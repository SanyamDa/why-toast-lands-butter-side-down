# Why toast lands butter-side down

An interactive explainer, built as a raw, loud test-lab page. Nudge a slice of toast off a table edge and watch a physics model of the fall: it tips over the edge, slides off, and has time for about half a turn before it hits the floor. Change the table, the nudge and the slice, and every frame is recomputed.

**Play it:** https://sanyamda.github.io/why-toast-lands-butter-side-down/

## What's inside

- **The drop rig** (the main interactive).
  - Sliders for table height, overhang, push speed, edge friction and slice length.
  - A true-scale side view with an outline every 1/30 s, a contact sheet of every frame, the landing verdict, and a phase-by-phase table.
  - A map of the outcome across table height × overhang. Click a square, or use the arrow keys and Enter, to drop that case.
- **The 3 m shelf:** a predict-then-reveal question.
- **Swat it off:** how hard you'd have to push to get butter-up.
- **Tally board:** many simulated drops, next to the real drop experiments.
- **Matthews' height argument:** why tables are the height they are, presented as his argument.

## Built with

- Plain HTML, CSS and JavaScript. No frameworks, libraries or build step.
- Fonts: [Anton](https://fonts.google.com/specimen/Anton), [Martian Mono](https://fonts.google.com/specimen/Martian+Mono) and [Tinos](https://fonts.google.com/specimen/Tinos), from Google Fonts (SIL Open Font License / Apache License).
- Written with help from Claude, Anthropic's AI assistant.

## How to run it

Open `index.html` in a browser. Or serve the folder locally:

```bash
python3 -m http.server 8000
```

Then go to http://localhost:8000.

## Files

| File | What it does |
|---|---|
| `index.html` | The page and all its text |
| `styles.css` | The brutalist look |
| `model.js` | The physics: pivoting, slipping off the edge, and free fall |
| `main.js` | The drop rig, the phase map and the smaller interactives |
| `FACTS.md` | Every claim on the page and its source |

## Credits and sources

Every claim on the page is sourced in [`FACTS.md`](FACTS.md), and the sources are also listed at the bottom of the page:

- Matthews (1995), "Tumbling toast, Murphy's Law and the fundamental constants", *European Journal of Physics*
- Bacon, Heald & James (2001), "A closer look at tumbling toast", *American Journal of Physics*
- Stewart (1995), "The Anthropomurphic Principle", *Scientific American*
- Matthews (2001), report of the schools drop experiment, *The Daily Telegraph*
- Associated Press (1996), on the Ig Nobel Prize for the 1995 paper

## License

[MIT](LICENSE)
