# CueTrellis

[简体中文](README.zh-CN.md)  ·  [Give the ferry a pause ↗](https://lttlin.github.io/CueTrellis/)

Two captions land on top of each other. Trim the overlap without retyping a line.

![Subtitle timing repair](docs/preview.png)

## Give the ferry a pause

1. The first two captions overlap by 280 ms.
2. Check Trim to stop each earlier cue at the next start.
3. Shift by 250 ms. Export and check the first start time of 00:00:00,900.

## Test a negative offset

Move the example back one second. The export button stays disabled until every cue starts at or after zero.

For cue i, trimming sets the end to the earlier of its original end and the next start. A uniform offset is applied afterwards.

### Does it overwrite the source?

Timing changes go to a fresh SRT. The text area continues to show the source. Use numbered UTF-8 cues with strictly increasing starts, up to 2,000 cues and 500 KB per file.

## Run and test

Open \`index.html\` directly in a browser. With Node.js 22 or newer, run \`npm test\` for the core logic and \`npm run build\` for a static copy in \`dist/\`. No package installation is needed.

Inspiration · [KnifeLemon/Filee](https://github.com/KnifeLemon/Filee). The implementation and sample data here are independent.

[Walkthrough](https://lttlin.github.io/tools/cuetrellis/) · [MIT](LICENSE)
