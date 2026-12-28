# Plurals

English has two forms. Do not copy that to other languages.

| Language | Forms needed for whole numbers |
|---|---|
| Japanese, Chinese, Korean, Thai, Vietnamese, Indonesian | other |
| English, German, Dutch, Swedish, Hindi, Turkish | one, other |
| French | one (0 and 1), other |
| Polish, Russian, Ukrainian | one, few, many |
| Czech, Slovak | one, few, other |
| Arabic | zero, one, two, few, many, other |

French, Spanish, Italian and Portuguese also have `many` for round millions. Add it if such numbers appear. `other` is required by the ICU format in every language.

Ask Node when unsure:

```bash
node -p "const r = new Intl.PluralRules('ar'); [0,1,2,3,11,100].map(n => n + ' ' + r.select(n))"
```

ICU (react-intl, next-intl, Lingui):

```
{count, plural, =0 {Your bag is empty} one {# umbrella} other {# umbrellas}}
```

i18next, in separate keys:

```json
{ "bag_zero": "Your bag is empty", "bag_one": "{{count}} umbrella", "bag_other": "{{count}} umbrellas" }
```

- Put the whole sentence in every form. Verbs and adjectives change as well.
- `one` is not always the number 1. In Russian it is also 21 and 31, so keep the placeholder there.
- In Arabic, `one` and `two` read better without a digit: مظلّة واحدة، مظلّتان.
- "1st, 2nd, 3rd" are ordinals: `selectordinal`, or `_ordinal_` keys.
- Vue I18n separates forms with `|` and needs a plural rule for languages such as Arabic and Russian. The check script does not read those forms.
