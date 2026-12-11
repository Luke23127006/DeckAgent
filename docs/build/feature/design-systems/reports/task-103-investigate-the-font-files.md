# Task 103 Report: Investigate the font files

Read this file to learn the result of Task 103, which measures the font files of the ten built-in design systems.

## Files changed

- None in the repository. The downloaded files are in a scratch folder outside the repository.

## Commands

| Command | Exit code | Result |
| --- | --- | --- |
| `curl` of `raw.githubusercontent.com/google/fonts/main/ofl/<family>/METADATA.pb` and `OFL.txt` (13 families) | 0 | each file found |
| `curl` of the WOFF2 files of `fonts.googleapis.com/css2` (16 weights, `latin` and `vietnamese`) | 0 | 32 files |
| Chrome (playwright-core, channel `chrome`) on the Heritage slide | 0 | `document.fonts.check` gives `true` for the two families |

## Sources

| Family | Folder | Licence | Variable or static | Subsets |
| --- | --- | --- | --- | --- |
| Inter Tight | `ofl/intertight` | OFL | Variable | latin, latin-ext, vietnamese, cyrillic, greek |
| Inter | `ofl/inter` | OFL | Variable | latin, latin-ext, vietnamese, cyrillic, greek |
| Space Grotesk | `ofl/spacegrotesk` | OFL | Variable | latin, latin-ext, vietnamese |
| Baloo 2 | `ofl/baloo2` | OFL | Variable | latin, latin-ext, vietnamese, devanagari |
| Nunito | `ofl/nunito` | OFL | Variable | latin, latin-ext, vietnamese, cyrillic |
| Lora | `ofl/lora` | OFL | Variable | latin, latin-ext, vietnamese, cyrillic |
| Source Sans 3 | `ofl/sourcesans3` | OFL | Variable | latin, latin-ext, vietnamese, cyrillic, greek |
| Lexend | `ofl/lexend` | OFL | Variable | latin, latin-ext, vietnamese |
| Montserrat | `ofl/montserrat` | OFL | Variable | latin, latin-ext, vietnamese, cyrillic |
| Playfair Display | `ofl/playfairdisplay` | OFL | Variable | latin, latin-ext, vietnamese, cyrillic |
| Be Vietnam Pro | `ofl/bevietnampro` | OFL | Static | latin, latin-ext, vietnamese |
| IBM Plex Sans | `ofl/ibmplexsans` | OFL | Variable | latin, latin-ext, vietnamese, cyrillic, greek |
| Manrope | `ofl/manrope` | OFL | Variable | latin, latin-ext, vietnamese, cyrillic, greek |

## Sizes

Each value is the `latin` file plus the `vietnamese` file of one weight.

| Family | Weight | Bytes |
| --- | --- | --- |
| Inter Tight | 700 | 27900 |
| Inter | 400 | 28636 |
| Space Grotesk | 700 | 17044 |
| Baloo 2 | 800 | 23428 |
| Nunito | 400 | 22436 |
| Lora | 700 | 26332 |
| Source Sans 3 | 400 | 21912 |
| Lexend | 600 | 20432 |
| Lexend | 400 | 19660 |
| Montserrat | 800 | 26912 |
| Playfair Display | 700 | 28888 |
| Be Vietnam Pro | 400 | 32700 |
| IBM Plex Sans | 600 | 32712 |
| IBM Plex Sans | 400 | 30792 |
| Manrope | 800 | 18140 |
| Manrope | 400 | 18820 |
| Total | | 396744 |

## Results

- The 16 files have a total of 396,744 bytes (about 388 KiB). Each family has the licence OFL and the subset `vietnamese`.
- The test slide has the fonts of Heritage (Playfair Display 700 and Be Vietnam Pro 400) as base64 data URLs and 10 lines of Vietnamese text. Its size is 197,121 bytes. Chrome draws each Vietnamese mark with the embedded fonts. Each family needs two `@font-face` rules (`latin` and `vietnamese`, with `unicode-range`), so the slide has four rules, not two.
- PowerPoint on Windows does not install any of the 13 families. A PPTX names the family. On a computer without it, PowerPoint uses another font. To keep the look, a PPTX must embed the font or the user must install it.

## STOP and retries

- Step 4: the STOP of the task. The tasks that bundle the fonts come in a later revision.

## What the commands do not prove

- The sizes are of the static files of Google Fonts for one weight. A variable file for all weights is larger.
- The commands do not open a PPTX in PowerPoint.
