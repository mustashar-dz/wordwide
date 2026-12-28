# Which library

First look in the project: `package.json`, an `i18n`, `locales`, `messages` or `lang` folder, a provider around the app. If something is there, continue with it. Read the documentation of the installed version before you write its configuration, because these libraries change.

| Project | Normal choice | Files |
|---|---|---|
| Next.js | next-intl | `messages/en.json` |
| React, Vite, Remix | i18next with react-i18next, or react-intl | `locales/en/common.json` |
| Vue, Nuxt | vue-i18n, @nuxtjs/i18n | `locales/en.json` |
| Svelte, SvelteKit | svelte-i18n, Paraglide | `messages/en.json` |
| Angular | @angular/localize, or Transloco | XLIFF, or JSON |
| Astro | the built-in i18n routing, with JSON files | `src/i18n/en.json` |
| Static HTML | one folder per language: `/`, `/ar/`, `/de/` | the pages themselves |
| Laravel, Django, Rails, WordPress | what the framework has | PHP, PO, YAML |

`check` and `pseudo` read JSON only. For XLIFF, PO, PHP and YAML use the framework's own check, then `look`.

## Addresses

For public pages prefer one address per language, `/de/prices`. Search engines and shared links need it. Add `<link rel="alternate" hreflang="...">` in every version, with `x-default`. A setting in `localStorage` is enough for an app behind a login.

## The switcher

- Write each language in its own language: Deutsch, العربية, 日本語. No flags: a flag is a country.
- Mark each name with its own `lang`, and with `translate="no"`.
- Stay on the same page after the change, and remember the choice.
- Suggest a language if you like. Do not redirect people by their location without a way back.

## The page

`<html lang>` and `dir` must be right in the first HTML, not only after the scripts have run. Load only the current language. Decide what happens when a text is missing: the source language is better than a key.
