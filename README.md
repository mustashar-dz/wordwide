# Wordwide

[![test](https://github.com/mustashar-dz/wordwide/actions/workflows/test.yml/badge.svg)](https://github.com/mustashar-dz/wordwide/actions/workflows/test.yml)

Make any website or web app speak any language, and prove that it still looks right. A localization skill for Claude Code and other AI coding agents, with four command line tools.

![Wordwide in 23 seconds](media/wordwide.gif)

Your own agent writes the translations. The tools do what it cannot judge from the code: they open every page in every language in a real browser and report what broke. Right-to-left languages such as Arabic and Hebrew are included. No dependencies, no account, no paid API.

```
$ npx github:mustashar-dz/wordwide look lab/broken --locales en,ar,de --pattern "?lang={locale}" --widths 390

1 page, 3 languages, 390 px: 20 to fix, 3 to review
...
ar  Arabic
  fix     Text on top of text, 390 px: p.price
          "€89" on top of "المرفأ", and 3 more like it
  fix     Still in the source language, 390 px: a.btn
          "Book a repair" the same text as on the source page
...
de  German
  fix     Page scrolls sideways, 390 px: section#letter button
          "Jetzt kostenlos abonnieren" the page is 112 px wider than the screen, because of section#letter button
  fix     Text is cut, 390 px: a.btn
          "Jetzt Schirm aussuchen" cut by a.btn
```

It also saves one HTML page, `wordwide.html`, with the languages side by side and the faults outlined. This is our test shop, first broken, then repaired:

![Contact sheet: the test shop in English, Arabic, German and Japanese, broken and repaired](preview.png)

## Four tools

| Tool | The question it answers |
|---|---|
| `scan` | Which text is written in the code, and which code will break in another language? |
| `check` | Are the translation files complete and correct in form? |
| `pseudo` | Would the layout survive longer text and right-to-left, before anything is translated? |
| `look` | What does each language really look like, on a phone and on a desktop? |

- **`scan`** reads HTML, JSX, TSX, Vue, Svelte and CSS. It lists hardcoded text, also in component properties, error messages and page descriptions, sentences built from pieces, home-made plurals, dates and numbers without a language, a missing `lang` or `dir`, and CSS or Tailwind classes that do not turn around, each with its replacement (`ml-4` to `ms-4`).
- **`check`** compares JSON files with the source language: missing keys, changed placeholders, plural forms the language needs and does not have, broken tags, empty or untranslated text, the wrong script, text that became much longer. ICU and i18next plurals, nested or flat keys.
- **`pseudo`** writes `en-XA` (accents, about 40% longer) and `ar-XB` (Arabic letters, right to left). Placeholders and tags stay intact.
- **`look`** finds text that is cut, overlapping, outside the screen or outside its box, pages that scroll sideways, text still in the source language (also in the page title, `alt`, `aria-label` and hidden labels), placeholders nobody filled in, and a wrong `lang` or direction. A layout fault that the source language has too is not blamed on the translation.

## Install

In Claude Code:

```
/plugin install wordwide --marketplace mustashar-dz/wordwide
```

Then ask in your own words: *"Translate my app into Arabic and German"*, *"Add a language switcher"*, *"Why does the Hebrew version look broken?"*.

The skill agrees on languages, tone and a glossary with you, moves the text out of the code, translates screen by screen, then checks, looks and repairs until nothing is left to fix.

In another agent that reads `SKILL.md` files, copy the folder [`skills/wordwide`](skills/wordwide). It works on its own.

## Use the tools alone

Node 22 or later. `look` also needs Chrome, Chromium or Edge.

```bash
npx github:mustashar-dz/wordwide scan .
npx github:mustashar-dz/wordwide check locales --source en
npx github:mustashar-dz/wordwide pseudo locales/en.json
npx github:mustashar-dz/wordwide look http://localhost:3000 --locales en,ar,de,ja --pattern "?lang={locale}"
```

The language can also be in the path (`"/{locale}/"`), in `localStorage`, in a cookie, in `Accept-Language`, or set by a function of your page. A folder of static files works in place of an address.

Add `--json` for data, or `--help` for the options. The exit code is 1 when there is something to fix, so the tools fit in CI. Lines marked `review` need a human decision and do not fail the run.

## Try it

[`lab/`](lab) is a small umbrella shop in English, Arabic, German, Japanese, French and Hindi, in two versions. The faults in the broken one are listed in its files.

```bash
git clone https://github.com/mustashar-dz/wordwide && cd wordwide
node cli/wordwide.mjs look lab/broken lab/fixed --locales en,ar,de,ja --pattern "?lang={locale}"
```

`look` serves the folders itself. To click through the shop in your own browser, start `node lab/server.mjs` in a second terminal. It runs until you press Ctrl+C.

The tests check that every planted fault is found, that the repaired shop gives no finding, and that ordinary code gives no false alarm. We planted the faults ourselves, so this shows that the tools work, not how much they would find in your app.

## Private by design

- The tools send nothing to us or to a translation service. `look` opens the addresses you name, and those pages load what they always load.
- The browser runs without a window, with a new temporary profile, never with yours. It is closed and the profile deleted at the end.
- `scan`, `check` and `look` never change your files. `look` writes `wordwide.html` and its pictures to `wordwide-look/`, `pseudo` writes its two files. Both stop rather than replace a file that Wordwide did not write.
- The server for a folder answers only on your computer. It refuses hidden files such as `.env` and links that lead outside the folder.

## What it does not do

- It does not judge whether a translation is good. Your agent writes it, and a person who speaks the language should read it. Legal, medical and financial text needs a qualified reviewer.
- `scan` works with patterns, not with a full compiler. It misses unusual code and sometimes flags text that is fine. Known gaps: single words and lowercase text in variables, texts in unusual component properties, and plain `.js` and `.ts` files that touch no page in a project without components. Folders named `build`, `out`, `dist`, `vendor` or `coverage` are skipped, and the report names them. Text from a database or CMS, in pictures and in emails is not read.
- `check` and `pseudo` read JSON only, not PO, XLIFF, YAML or PHP, and not the `|` plurals of Vue I18n.
- `look` does not read frames (`<iframe>`) or shadow DOM, so an embedded form or payment page is not checked. It does not log in, click, or open menus and dialogs. It uses one browser engine, Chromium.
- `look` measures text. A drawing behind the words, a poor font, an arrow that points the wrong way or a letter that your font lacks is for your eyes: open the contact sheet.

Each report ends with what was not checked. Read that part too.

## Contribute

A false alarm or a missed case is the most useful report. Open an issue with the smallest example. Corrections from native speakers for the texts in `lab/` are welcome. To report a weakness in Wordwide itself, see [SECURITY.md](SECURITY.md).

## License

MIT. Made by [Mustashar](https://mustashar.org). This is an independent project, not an Anthropic product.
