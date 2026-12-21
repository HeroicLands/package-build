---
# SPDX-License-Identifier: CC-BY-SA-4.0
"@heroiclands/package-build": patch
---

**Content authoring**

- In a span with a `lang` tag, `#` immediately before digits marks an ordinal: `[gar-au meqes #6]{.name lang="khel"}` reads "Gar-Au Meqes the sixth", and a bare number stays a cardinal. The notation is shown as written. It is not read in wikilink labels, in spans with no `lang`, or in code, and a declared form still cannot contain `#`.
- A name span keeps its capitals. The Roman check accepts a capital where the language lists the lowercase letter, and a `#` before digits.

**Encodings**

- Encoding a span into a script writes an ordinal as the script's own ordinal form, a sound-encoding mapping named `#6`, or, where the script has none, as the shared ordinal marker U+E014C before the number. Decoding returns `#6`.
- Encoding a span into a script with no capitals writes the shared capital marker U+E014B before each capital letter. The marker draws nothing, and decoding reads it as "the next letter is a capital". A script with a capital of its own needs no marker. Sentence-initial capitals outside a span carry none.
- A number whose digits the encoding cannot write is reported as `encoding.ordinal-unwritable`, naming the language and the number. A capital that cannot be marked is `encoding.capital-unwritable`.
- Text with neither notation encodes and decodes as before.
