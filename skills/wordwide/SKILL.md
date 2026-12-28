---
name: wordwide
description: Translate a website or web app into any language and prove that it still looks right. Finds hardcoded strings, sets up i18n, writes the translations with context and correct plural forms, checks the locale files, and opens every page in every language in a real browser to find cut text, overlaps, sideways scrolling and right-to-left faults. Use it for localization, internationalization, i18n, l10n, "translate my app", "translate my website", "add Arabic", "add another language", multilingual sites, language switchers, RTL support for Arabic, Hebrew, Persian or Urdu, missing translation keys, pseudo-localization, or a translated page whose layout is broken.
---

# Wordwide

You write the translations. The scripts find what cannot be seen by reading code: what was forgotten, what is formally wrong, and what broke on the screen.

`scripts/` is next to this file. Node 22 or later. Nothing to install.

## 1. Agree with the user

Ask, in one message, only what the project does not already answer:

- Which languages, and which region if it matters (`pt-BR` or `pt-PT`).
- Formal or informal address: German *Sie* or *du*, French *vous* or *tu*.
- Names that are never translated, and terms with a fixed translation. Write them in a glossary file next to the translations and keep to it.
- Is there legal, medical, financial or safety text? A qualified person has to review it. You may draft it, marked as a draft.

## 2. Scan

```bash
node scripts/scan.mjs . --source en --keep "BrandName"
```

`fix` lines are to be repaired. Open the `review` lines and decide: many of them are real text in variables, objects and page settings. The report names the folders it skipped and what it can miss. For a language written right to left, repair the CSS now, before any translation: see [references/rtl.md](references/rtl.md).

## 3. Set up, then extract

Keep the i18n library the project has. If it has none, use the normal one of its framework: see [references/frameworks.md](references/frameworks.md). Do not add a second one, and do not write your own.

Move the text screen by screen:

- One message for one sentence, with named placeholders. Never join pieces: other languages have another word order.
- Keys describe the place and the role: `cart.empty.title`, not `text_17`. The same English word in two roles gets two keys, because "Book" can be a noun or a verb.
- Counts use plural forms: see [references/plurals.md](references/plurals.md). Dates, numbers and money use `Intl` with the language of the page.
- Do not forget the page title, the meta description, `alt`, `aria-label`, placeholders, form errors, emails and texts from the server.

Run the project's own tests and the scan again.

## 4. Try fake languages first

```bash
node scripts/pseudo.mjs locales/en.json
```

Open the app in `en-XA` (longer) and `ar-XB` (right to left). Plain English that is still visible was not extracted. Repair the layout now, while no translation can be blamed. Delete both files afterwards. The script never replaces a file it did not write.

## 5. Translate

Work by screen, not by file order, and read the screen first. For each text ask what it does there: a button is an action, a title is not a sentence.

- Translate the meaning. Keep the tone and the glossary.
- Keep placeholders, tags and entities exactly. They may move inside the sentence.
- Write every plural form the language needs, not a copy of one form.
- Short places need short words. If the natural word is too long, change the layout before you damage the language.
- Use the typography of the language: quotation marks, the French space before `?`, Arabic `؟` and `،`.
- Long German compounds may carry a soft hyphen (`\u00ad`) where they may break.
- Unsure about a term or about who is speaking? Ask, or note it for the report. Do not guess silently.

## 6. Check the files

```bash
node scripts/check.mjs locales --source en --keep "BrandName"
```

Repair every `fix`. A `review` may be right, for example a word that is the same in two languages.

## 7. Look at the screen

```bash
node scripts/look.mjs http://localhost:3000/ http://localhost:3000/cart \
  --locales en,ar,de,ja --pattern "?lang={locale}"
```

The first locale is the source. Other patterns: `"/{locale}/"` (with `--bare en` if English has no prefix), `"localStorage:lang={locale}"`, `"cookie:NEXT_LOCALE={locale}"`, `header`, `'js:setLang("{locale}")'`. A folder of static files works in place of an address.

The script writes `wordwide.html`, the contact sheet, and one picture per language and width to `wordwide-look/`. Add that folder to `.gitignore`. If it stops because a file there is not its own, choose another folder with `--out`.

Then **open the pictures yourself**, at least one per language and width. The script measures text. It does not see that a drawing runs behind the words, that an arrow points the wrong way or that a font looks poor.

Pages behind a login, frames (`<iframe>`), shadow DOM, menus, dialogs, errors and empty states are not read by the script. Reach them with the browser tools you have, or name them in the report.

## 8. Repair and repeat

Repair the cause, not the one language: a flexible width instead of a smaller German font, a logical property instead of a second rule for Arabic. Then run steps 6 and 7 again until there is nothing left to fix.

## Report

- Languages, screens and number of texts.
- What was found and repaired, with the contact sheet.
- Texts a person must read before publishing: legal, medical, financial and safety texts, slogans, and every doubt you noted.
- **What was not checked**: screens you did not open, frames, content in a database or CMS, emails, text inside pictures, other browsers.

Say that you translated the text and that no native speaker has read it, unless one has. Never call a translation certified.
