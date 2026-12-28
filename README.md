# CueTrellis

[简体中文](README.zh-CN.md)  ·  [Give the ferry a pause ↗](https://lttlin.github.io/CueTrellis/)

Paste an SRT or choose **Open SRT**. Use **Shift all** for a fixed delay. If the first line is in sync but the last one drifts, use **Two-point sync**. Double-click `index.html` to work offline with no installation or dependencies.

![Subtitle timing repair](docs/preview.png)

<details>
<summary>View the worked example</summary>

![The first bilingual subtitle can stay on screen for another 384 milliseconds](docs/practice.png)

[Download the subtitles · SRT](docs/harbor-dawn.srt)

Open the Harbor Dawn SRT and choose Next. Cue 1 can end at 1.404 seconds instead of 1.020. Confirm the extension. Cue 2 needs a larger gap. Go to cue 3, extend it, then try Undo.

</details>

## Give the ferry a pause

1. Choose **Load example**. The first two captions overlap by 280 ms.
2. Check **Trim overlaps at the next cue’s start**. Two cues are shortened, leaving no overlaps.
3. Enter `250` in **Offset (ms)**. The first cue now runs from `00:00:00,900` to `00:00:02,510`.
4. Choose **Save SRT** to download `retimed.srt`. **Reset timing** clears both timing modes and trimming in one click, keeping the current source. Loading the example replaces the source.

The slider and number field use whole milliseconds from −5000 to 5000. Negative values move cues earlier. Try −1000 on the example. Export pauses because the first cue would start before zero. At −650 it starts exactly at zero.

## Correct drift using two cues

1. Load the example and choose **Two-point sync**. Select the earlier and later cues by number and original start. They default to the first and last cues. Changing a selection fills in that cue’s original start.
2. Keep cue 1 at `00:00:00,650`. Set cue 5 to `00:00:09,010`. The interval grows by 10%. Cue 3 now runs from `00:00:04,500` to `00:00:06,799`.
3. Review **Timing preview**. Changed starts, ends and overlaps show the original value followed by the export value. Unchanged values appear once. The coral bars mark cues that still overlap the next cue.

The two modes are independent. Each works from the original timestamps. Given source starts A and B and target starts A′ and B′, each start and end t becomes `A′ + (t − A) × (B′ − A′) / (B − A)`. The same formula applies before A and after B. Both pairs must be strictly increasing. Use `HH:MM:SS,mmm` or `HH:MM:SS.mmm` for targets.

Times round to the nearest millisecond, with ties going to the later time. Very short cues retain at least 1 ms. If two starts coincide after rounding, increase the gap between the targets. Trimming then shortens each overlapping cue to the next start. **Overlaps** measures the time shared by adjacent cues. **Trim** shows how much was removed, which can be longer when one cue contains another.

## Check reading speed

Below the source, **Reading speed** shows how many cues are too fast or too short. Expand the heading to set the maximum speed (1–60 characters per second) and minimum duration (1–10,000 ms), both whole numbers. **Reset limits** restores 12 characters per second and 1,000 ms. Checking a cue or changing the limits leaves the export unchanged. An invalid limit pauses the check and hides suggestions.

1. Choose English, then **Load example** and **Reset limits**. Cue 4 exceeds the speed limit. Cue 5 is exactly at the limit and passes.
2. Set the minimum to `1500` ms and turn on trimming. Cues 3 and 4 are too fast. Cues 2 and 5 are too short. In **Timing preview**, cue 3 now has 22 characters over 1,780 ms, or 12.4 characters per second.
3. **Next** selects cue 2’s dialogue in the source. Press **F8** in the source to move to cue 3 or **Shift+F8** to go back. Navigation wraps. A cue with both warnings counts in both totals and gets one stop.

Speed uses the displayed duration after shifting, two-point synchronization and any trimming. The comparison uses the unrounded rate. Punctuation counts, while whitespace, line breaks and common formatting such as `<i>`, `<font>` and `{\an8}` are ignored. The browser counts grapheme clusters, so CJK characters, accented letters and joined emoji such as 👩🏽‍🚀 each count as one visible character. Older browsers without `Intl.Segmenter` use an approximation.

## Give a flagged cue more time

1. Choose English, **Load example**, then **Reset limits** under **Reading speed**. Choose **Next** to select cue 4. Its 23 characters need 1,917 ms at 12 characters per second. It currently lasts 1,770 ms, and the gap before cue 5 is 550 ms.
2. Review the suggested end, `00:00:07,700 → 00:00:07,847`. Choose **Confirm +147 ms**. The fast count drops from 1 to 0. The preview and **Save SRT** now use the new end. The source, dialogue, start time and next cue stay unchanged.
3. Choose **Undo extension** to return to `00:00:07,700`. Set the minimum to `2000` ms and choose **Previous** to select cue 2. It needs 650 ms more, but only 540 ms is available. The reason appears in place of the confirmation button.

Each suggestion uses the longer of the minimum duration and the time required for the speed limit, rounded up to a whole millisecond. It uses only free time immediately after the adjusted cue, up to and including the next start. If the gap is occupied or too small, the end stays put. The last cue is never extended because the video length is unknown.

Confirm changes one at a time and undo them in reverse order. Language and reading limit changes preserve confirmed ends. Editing the source, loading another SRT or example, changing timing (including trimming) or resetting timing clears the extensions. Set timing first, then review the flagged cues.

## Files and languages

- Use a numbered UTF-8 SRT, up to 2,000 cues and 500 KB (500,000 bytes). Separate cues with a blank line. Starts must increase, and each end must follow its start. Valid times range from `00:00:00,000` to `999:59:59,999`.
- Invalid input or timing disables export until corrected. A failed file import keeps the previous source. Choose **Reset timing** to resume or open another file.
- The preview and download use the same adjusted cues. Export numbers them from 1, uses comma milliseconds and LF line endings, and preserves dialogue, spaces and line breaks. All subtitle processing stays in the browser.
- The language menu supports English, Simplified Chinese, Traditional Chinese, Japanese, Korean and Spanish. **Auto** follows the browser’s language preferences and falls back to English. An explicit Chinese script takes priority over the region. Hong Kong, Macao and Taiwan default to Traditional Chinese. Only a manual language choice is stored, under `CueTrellis.language.v1`. Auto clears it. Switching languages keeps your work, even if storage is blocked.

## Run and test

Open `index.html` directly in a modern browser. With Node.js 22 or newer, run `npm test` for timing, reading speed, duration fixes, source selection, SRT and language tests and `npm run build` for a static copy in `dist/`. No package installation is needed.

Inspiration · [KnifeLemon/Filee](https://github.com/KnifeLemon/Filee). The implementation and sample data here are independent.

[Walkthrough](https://lttlin.github.io/tools/cuetrellis/) · [MIT](LICENSE)
