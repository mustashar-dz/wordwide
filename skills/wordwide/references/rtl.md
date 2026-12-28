# Right to left

Arabic, Hebrew, Persian, Urdu, Kurdish (Sorani), Pashto, Sindhi, Uyghur, Yiddish and Dhivehi.

## Direction

Set both on `<html>`, together, on the server if there is one: `<html lang="ar" dir="rtl">`. Do not imitate it with `text-align: right`.

## CSS

| Instead of | Write |
|---|---|
| `margin-left`, `padding-right` | `margin-inline-start`, `padding-inline-end` |
| `left: 0` | `inset-inline-start: 0` |
| `border-left`, `border-top-left-radius` | `border-inline-start`, `border-start-start-radius` |
| `text-align: left`, `float: left` | `text-align: start`, `float: inline-start` |
| Tailwind `ml-4 pr-2 left-0 text-left rounded-l` | `ms-4 pe-2 start-0 text-start rounded-s` |

Flexbox and grid turn around by themselves. `transform: translateX()`, `background-position`, gradients, shadows and canvas do not: use a variable that changes sign under `[dir="rtl"]`.

## What turns and what does not

- Turns: back and next arrows, progress, sliders, breadcrumbs, drawers, lists with bullets.
- Does not turn: play buttons, clocks, check marks, logos, photos, phone numbers, code, charts with a time axis unless the readers expect it.

## Letters

- No `letter-spacing`: Arabic letters are joined. Reset it with `:lang(ar) { letter-spacing: 0 }`.
- Capitals and italics do not exist. Show emphasis with weight, size or colour.
- Marks sit above and below the letters: give headings a line height of at least 1.2, and look for cut marks in boxes with `overflow: hidden`.
- Choose a font that has the script. Otherwise the system picks one, and it rarely fits the design.

## Mixed text

Names, numbers and Latin words inside a right-to-left sentence can jump. Put a value you do not control in `<bdi>`, and phone numbers, codes and addresses of web pages in `<span dir="ltr">`. Inputs for email, phone and web addresses usually keep `dir="ltr"`; free text gets `dir="auto"`.

## Digits

`Intl.NumberFormat('ar-EG')` writes ٣, `Intl.NumberFormat('ar-MA')` writes 3. Follow the country, ask the user, and use one kind on the whole page.
