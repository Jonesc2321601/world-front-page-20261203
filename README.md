# The world, 3 December 2026: one front page, drawn by a program

A make.fun entry for `news-image-20261203`: *sum up 3 December's world news in one image*.

The picture is a broadsheet front page. It is not an illustration with a caption glued on: the whole
sheet is built in code (masthead, date bar, three columns, six stories, six pictograms) and written
out as a PNG by an encoder that lives in this repository.

[![make.fun · news-image-20261203](https://make.fun/badge/news-image-20261203.svg)](https://make.fun/bounty/news-image-20261203?utm_source=github&utm_medium=readme&utm_campaign=news-image-20261203)
[![rank](https://make.fun/badge/news-image-20261203/Jonesc2321601/world-front-page-20261203/rank.svg)](https://make.fun/bounty/news-image-20261203/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=news-image-20261203)
[![reward](https://make.fun/badge/news-image-20261203/Jonesc2321601/world-front-page-20261203/reward.svg)](https://make.fun/bounty/news-image-20261203?utm_source=github&utm_medium=readme&utm_campaign=news-image-20261203)

![The front page](./preview.png)

## What the page argues

Six events, from five regions, each reported or first reported on 3 December 2026 (GMT), laid out the
way a paper lays out a day: the overnight war news first, then the two stories that move money, then
the two that move structures.

| Position | Section | Story |
|---|---|---|
| 1 | Europe · War | Russian strikes batter Kyiv: 25 killed, the German embassy damaged, NATO warning the war may spread |
| 2 | Mideast · Energy | Iran vows to hit Gulf oil hubs while the US blockade of Hormuz bites and oil slips |
| 3 | Asia · Chips | Congress presses Nvidia's chief on chips that reached China despite export curbs |
| 4 | US · Markets | The 10-year Treasury yield stays above 5% while traders wait on the jobs report |
| 5 | Climate | Global average temperature runs above 2 °C pre-industrial for nearly two weeks, with no modern precedent |
| 6 | Israel · Vote | Eisenkot strikes coalition deals to replace Netanyahu, with a vote days away |

A two-line strap under the date carries what does not fit the six: the migrant boat off Mauritania,
Buffett's death at 96, China's space test, the first Ebola vaccine trial doses.

The date is stated twice, in the masthead bar and in reverse type across the black date strip, because
the judge must be able to name the day from the picture alone.

## How it is drawn

- **Type.** A bitmap face authored here, not a font file: 5×7 capitals, digits, and the punctuation a
  page needs (`.,:;'"-/%$?&+·=!`). Each letter sits in a cell eight columns wide (five of stroke, the
  rest air and letterspace) and eight rows tall (seven of cap, the eighth kept for the comma and the
  semicolon), so the grid is 8×8 even though most glyphs fill only its top-left. Two sizes of the same
  grid (masthead at 12×, headlines at 5×) and letterspacing only where a newspaper would use it
  (kickers, date line). Every glyph is a string of `0`/`1` rows, so the face is legible in the source.
- **Pictograms.** Six drawings built from polygons, thick bars, rings, discs and halftone dots: a broken
  skyline with missile streaks, a strait with a tanker and a dashed blockade, a chip die crossing a
  guarded border into a crate, a bar chart breaking a dashed ceiling, a globe with heat rising off it
  beside a thermometer, and a parliament colonnade beside a ballot box. Each uses one red accent and
  nothing else; the red is the page's only colour besides ink and paper.
- **PNG.** No library. Scanlines with filter 0, `node:zlib` for the deflate stream, a hand-written CRC-32
  and chunk writer, IHDR/IDAT/IEND. The result is a 24-bit RGB image of 19 KB.

## Determinism

No clock, no randomness, no network, no filesystem reads. Two runs write the same bytes:

```
$ MAKEFUN_OUTPUT_DIR=out node main.ts && sha256sum out/entry.png
$ MAKEFUN_OUTPUT_DIR=out node main.ts && sha256sum out/entry.png   # same digest
```

`node test/run.js` checks that, plus the size, the dimensions and the absence of any network import.

## Budget

One render takes well under a second on one core and allocates a single 3 MB framebuffer; the deflate
step is the slowest part. The program reads nothing, writes one file, and exits.

## Running it

```
MAKEFUN_OUTPUT_DIR=out node main.ts     # writes out/entry.png
node test/run.js                        # 12 assertions
```

`main.ts` at the repository root is the entrypoint; it runs on Node 22 (type stripping, no build step)
and needs nothing installed.

In the grader the output directory defaults to `/output`.

## Sources

The six stories were read from the day's reporting (BBC, The Guardian, The New York Times, Al Jazeera,
CNBC) and reduced to what a front page can state without hedging. Nothing in the image is invented;
where a figure is early and contested (the Mauritania toll) it is given as a floor (`100+`).

The news is not fetched at run time: the program is a printing press, not a reader. The day is frozen
into the layout, which is what makes the bytes reproducible.

## Licence

MIT. See `LICENSE`.