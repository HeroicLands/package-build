---
shortcode: guidesromandon
name: { full: "Rómandon text in body prose" }
type: doc
subType: howto
texinfo:
  parent: homepage-root
  after: [guidesinventedscripts]
---

# Rómandon text in body prose

A setting's names, its coined words and the words of its tongues, written in the
roman alphabet, are Rómandon text: a reader reads them by the setting's spelling
guide, not as English. The build marks every such run in a note's body with the
class `rmn`, on the website, in the Foundry journal and in the book, so each
target can set it apart from the English around it.

The rule that selects the runs reads declared data only. It never guesses from
the shape of a word: a word is Rómandon because a note declares it, or because
an author marked it. It applies to body text alone; a note's title, its
infobox and the Foundry interface are not body text and never carry the class.

## What is selected

### Marked text

Text an author marks is selected whole.

- **A name span.** `[Khelathu]{.name}` carries `rmn` beside `name`. A name link
  is a link inside a name span, `[[place-khelathu|Khelathu]]{.name}`, and is
  selected the same way. Every name span carries the class unless it explicitly
  names English with `lang=en` (or an English language tag such as `en-US`).
  `[Khelathu]{.name lang=khe}` and `[Khelathu]{.name lang=la}` both carry `rmn`;
  `[The Gate]{.name lang=en}` takes no class, and nothing inside it is selected.
- **A span in one of the package's languages.** `[sathra]{lang=khe}` carries
  `rmn` when `khe` is a language the package configuration declares under
  `languages`, other than English, and the span is written in roman. A run set
  in a script face, in a generic font or as IPA is not Rómandon text and is
  never selected; neither is a span in a language the package configuration
  does not declare, such as `[ad astra]{lang=la}`.
- **An italic citation of a word.** `_sathra_` is selected when its whole text
  is a form or a variant that a language note declares in `data.words`, of any
  class. This is how a note cites a word of its lexicon in English prose.

### Declared forms in prose

A word in ordinary prose is selected when it equals a form a note declares as a
name or a demonym. The forms come from four places:

- every form a note lists in `name` under a language code, every code but `en`,
  whether the language's names are a list or a map (its `full` and `aliases`);
- every demonym a note's `name` states, its own `demonym` and the `demonym` of
  each language's map of names, with its regular plural: the demonym plus `s`,
  unless it already ends in `s`;
- the `name` of every `data.register` row of a language note, regardless of its
  `tongue` tag;
- every `data.words` entry whose class is `name`, with its modifiers, and its
  variants.

A demonym is selected the way a name is, but it is not a name: it never
resolves a link label or a name span, and many notes may state the same
demonym without making a name ambiguous. A culture note that states

```yaml
name:
  full: Viléria
  demonym: Vilérian
  aelw: { full: Vileira, demonym: Vileiran }
```

declares `Vilérian`, `Vilérians`, `Vileira`, `Vileiran` and `Vileirans` as
forms, so "the Vilérian court", "the Vilérians" and "a Vileiran envoy" each
select the demonym as a run. The plural is added whatever the people's own
plural is: `Khelathi` declares `Khelathi` and `Khelathis`, and a demonym that
already ends in `s` declares no second `s`.

A form is matched by these rules:

- **Whole words only.** A word joined to another by an apostrophe or a hyphen is
  never cut: `Khelathi-born` is one word, and it is not the form `Khelathi`.
- **Case and apostrophe do not matter**, but the text must begin with a capital.
  A name that is also a common English word is selected in a link, a name mark,
  or on a page linking its note. The common-word list uses Dale–Chall and the
  additional forms `dun`, `fen`, `ford`, `mere`, `moor`, and `wold`. The
  supplement is a small reviewed list, not a complete English dictionary.
  [Dale–Chall](https://github.com/words/dale-chall) is an MIT-licensed
  dependency. The landscape terms are checked against English dictionaries,
  including [Merriam-Webster on fen](https://www.merriam-webster.com/dictionary/fen)
  and Cambridge on [moor](https://dictionary.cambridge.org/dictionary/english/moor)
  and [wold](https://dictionary.cambridge.org/dictionary/english/wold).
- **The apostrophe form does not matter.** U+2019 and U+0027 match each other,
  so `Au’Khelathu` and `Au'Khelathu` are the same name.
- **The longest form first.** Where `Tvurn` and `Tvurn Hal` are both declared,
  "at Tvurn Hal" selects the two words together.
- **A possessive stays outside.** In "Khelathu's roads" the run is `Khelathu`.
- **Neighbours join.** Two forms separated by one space are one run:
  "the Khelathi Khelathu road" selects `Khelathi Khelathu` once.
- **Letters, apostrophes and hyphens.** A form is matched only when its words
  are made of letters, marks and digits joined by apostrophes and hyphens, with
  single spaces between them. A form that holds any other character, such as
  the period in `St. Aldric` or a comma, slash, ampersand or parenthesis, is
  never matched in prose; mark such a name with a name span instead.

Prose means paragraphs, list items, quotations, table cells, headings, footnotes
and the text of a link.

## What is never selected

- Verse, in a verse div or an inline verse.
- Code: a code span, a fenced block, and a raw `<code>`, `<pre>`, `<kbd>`,
  `<samp>`, `<script>`, `<style>` or `<button>` element.
- A link's address, an autolink, a bare URL such as
  `https://example.org/Khelathu` or `www.example.org/Khelathu`, and an email
  address.
- A Foundry enricher's address or syntax. Only an `@UUID` label can be
  selected. Every other enricher, including the labels of `@Compendium` and
  `@Embed`, stays as written.
- A name span marked with English, such as `[Khelathu]{.name lang=en}`.
- An image's alternative text.
- A run or a block in a script face or a generic font, and IPA.
- Text already inside a selected span: it is never wrapped a second time, and a
  span an author writes as `[Khelathu]{.rmn}` keeps its one class.

Heading ids and link addresses are attributes, so the selection never changes
them, and a heading's `{#id …}` attribute suffix is left as written on every
target.

A render with no package behind it, such as the buffer-only editor preview,
selects nothing. Forms are read from the package's own notes: a name declared
only by a package this one depends on is selected where an author marks it.

## A worked example

A Khelathi language note declares its register, and a culture note declares the
demonym of a neighbouring people:

```yaml
# skill-khelathilng.md
data:
  register:
    - { name: Khelathi, tongue: khelathi }
    - { name: Khelathu, tongue: khelathi }
  words:
    - { form: sathra, class: n, gloss: river }

# lore-vilari.md
name: { full: Viléria, demonym: Vilérian }
```

This prose:

```markdown
The Khelathi legions crossed the _sathra_ into [Khelathu]{.name}, and
**Khelathu's** Vilérian traders fled.
```

renders on the website as:

```html
<p>
  The <span class="rmn">Khelathi</span> legions crossed the
  <em><span class="rmn">sathra</span></em> into <span class="name rmn">Khelathu</span>, and
  <strong><span class="rmn">Khelathu</span>’s</strong>
  <span class="rmn">Vilérian</span> traders fled.
</p>
```

`Vilérian` is a demonym and takes the class, and the possessive stays outside
the run.

## Capitals and ordinals in a name span

A span with a `lang` tag holds a name or phrase of that language. Two notations
apply inside such a span. The ordinal notation also applies to a name in English
prose, as [regnal numbers in English prose](#regnal-numbers-in-english-prose)
describes.

### Capitals

A Rómandon name keeps its capitals. `[Gar-Au Meqes]{.name lang="khel"}` is
written with a capital on each part of the name. A capital at the start of an
English sentence is grammar, not part of a name, and carries no notation.

A script may have no capital letters. When a span is encoded into such a
script, the encoder writes an invisible capital marker, U+E014B, before each
capital letter. The marker draws nothing. Decoding reads it as "the next letter
is a capital". `Gar-Au` carries two markers, one for `G` and one for `A`. A
script that has capitals of its own writes them and needs no marker.

Lexicon lookups and the encoders compare words with case folded, so a capital
never hides a word from the lexicon.

### Ordinals

In Rómandon, a number by itself is a cardinal. A number with `#` immediately
before its digits is an ordinal. `[gar-au meqes #6]{.name lang="khel"}` is "Gar-Au
Meqes the sixth". Rómandon text does not use Roman numerals for regnal numbers.

The notation is shown as written, in the Rómandon face. These places keep `#6`
as plain characters:

- the label of a wikilink, so `[[address|gar-au meqes #6]]` shows `#6`;
- a span with no `lang` tag that is not a `.name` span;
- code.

The marker is not part of automatic form matching. A declared form still cannot
contain `#`.

When a span is encoded into a script, the encoder writes the ordinal the way the
script writes ordinals:

- A script with a distinct ordinal form for the number supplies it as a mapping
  named `#6`, beside its digit mappings. The ordinal then encodes to that form.
- A script with no distinct form writes the shared ordinal marker, U+E014C,
  before the number. The marker draws nothing. Decoding reads it as "the next
  number is an ordinal".

Either way, decoding the script text gives `#6` back. A number whose digits the
script cannot write is a finding, `encoding.ordinal-unwritable`, that names the
language and the number. The encoder never guesses a form.

A name span that uses both notations looks like this, and encodes to a script
with no capitals as two capital markers, the name's sounds, the ordinal marker
and the digit:

```markdown
[Gar-Au Meqes #6]{.name lang="khel"}
```

The inventory check on a span's Roman text accepts a capital where the language
lists the lowercase letter in `data.roman`, and accepts `#` immediately before
digits.

### Regnal numbers in English prose

A name in English prose keeps its capitals and carries no `lang` tag. Its
regnal number uses the ordinal notation all the same, as in
`[Gar-Au Meqes #6]{.name}`. Every target shows the number as an uppercase Roman
numeral, so the site, Foundry and the book all read "Gar-Au Meqes VI".

The build reads `#` as a regnal number only when all of these hold:

- the span has the `.name` class and states no `lang`, `font` or `enc`;
- no span, div or verse div around it states one of those keys;
- a space comes before the `#`, and other text of the span comes before the
  space;
- digits follow the `#` directly, and the first digit is not 0;
- no letter, digit or second `#` follows the digits.

A number from 1 to 3999 becomes a numeral. Every other `#` in the span stays as
written, and so does a larger number. To show the characters `#6` after a name,
write `\#6`.

```markdown
[Gar-Au Meqes #6]{.name data-type="being/npc"} built the wall.
[Meqes #6 and Meqes #7]{.name} shared the throne for a year.
```

The first line shows "Gar-Au Meqes VI" and the second "Meqes VI and Meqes VII".

An untagged name span is never encoded. An encoding's own reading of `#`
therefore never applies to it. A script that counts in sixteens reads a lone
`#` as thirteen, but only in a run that selects its encoding. A `.name` span
inside such a run belongs to the run, which reads the notation as the sections
above describe.

## What each target writes

| Target  | A prose match or a citation | A marked span                               |
| ------- | --------------------------- | ------------------------------------------- |
| Site    | `<span class="rmn">`        | `rmn` added to the span's own `class`       |
| Foundry | `<span class="rmn">`        | `rmn` added to the span's own `class`       |
| Book    | `#book-romandon[…]`         | `#book-span` with `"rmn"` among its classes |

In the book, `book-span` passes a span carrying `rmn` through `book-romandon`, so
the book has one hook for every Rómandon run.

A Foundry UUID link whose entire label is selected is wrapped in `rmn`. In
journal prose, a mixed label such as `@UUID[…]{Road to Khelathu}` carries a
`data-sohl-rmn-link` marker on its wrapper. The marker stores a JSON object
with the expected `label` and ordered `runs`. Each run has zero-based UTF-16
offsets `start` (inclusive) and `end` (exclusive). The Song of Heroic Lands
system uses the marker to style the selected text after Foundry creates the
link. A missing marker or a changed label leaves the link in Foundry's own
rendering.

## The face

The [`romandon`](../configuration.md#romandon) section of the configuration
names the face for Rómandon text, Andika unless a package names another, and
the size factor it takes beside each body face, so that its lowercase letters
stand as high as the body text's.

The face comes from the HeroicLands fonts. Their `fonts.json` registers
Andika as a text face, and they ship its regular, italic, bold and bold italic
styles with SIL's licence. A package gets the fonts by pinning their release
zip under [`fonts`](../configuration.md#fonts) and fetching it:

```yaml
fonts:
  url: https://github.com/example/fonts/releases/download/v2.2.0/fonts-2.2.0.zip
  sha256: "0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef"
```

```bash
package-build deps fetch
```

The digest is the one in the `.sha256` file the release attaches beside the
zip. The fonts are released only as this zip.

A package with the fonts, and whose notes have at least one run the rule
selects, gets the face on every target:

- **Site.** `package-build site build` copies the face's WOFF2 files and its
  licence with the fonts stylesheet to `fonts/heroiclands/<version>/`, and the
  theme links the stylesheet from every page. The stylesheet ends with the
  rule for the class, at the factor stated for Lora, the site's body face.
- **Foundry.** `package-build assets` stages the same files under
  `fonts/heroiclands/` in the package, and the manifest names the stylesheet
  in `styles`. A journal is set in the world's own body face, which the
  package does not know, so the Foundry rule sets the face at factor 1.
- **Book.** The compiler finds the face's TrueType files in the fonts,
  and `book-romandon` sets the face at the factor stated for the book's serif,
  `pdf.fonts.serif`.

With Andika's default sizes, the site and the Foundry module write:

```css
.rmn {
  font-family: "Andika", var(--font-body, serif);
  line-height: 1;
}
```

and a book set in Libertinus Serif writes:

```typst
#let book-romandon(body) = text(font: ("Andika", "Libertinus Serif"), size: 0.9em, body)
```

A factor other than 1 adds `font-size` to the rule, such as `font-size: 1.05em`
beside Noto Serif. The line height of 1 keeps a name from raising its line.
Neither target sets a weight or a style: a run takes the surrounding text's,
so a name inside bold text is set in Andika's bold and a name in italic prose
in its italic. The body face follows the face in each font list, for any
character the face does not draw.

The default face is optional. A package whose fonts do not register Andika, or
that has no fonts, applies no face: its `rmn` runs stay in the body face, no
face file ships, and `book-romandon` returns the run as it is. A package whose
notes have no selected run ships no face file and writes no rule, whatever its
fonts register, and its book's `book-romandon` returns the run as it is. A face
the section names other than Andika must be a text face the package's fonts
register; a site build, a stage and a book refuse any other with
`config.romandon-face-unregistered`.

### When the face ships

Each target decides for itself whether the notes have a selected run, and so
whether it ships the face: the site, the Foundry module and the book. Every
decision reads the same notes, those under the content tree outside
`skipDirectories`, with the forms taken from their frontmatter. A stage run on
its own, a manifest and a full content build therefore agree while the notes are
unchanged.

- **A package that declares a form, cites a word or configures a language
  other than English** ships the face to every target. The build adds text to
  notes before the rule is applied: the generated sections list notes by their
  names, and tables set fields of other notes. That text is not read when the
  decision is made, so a declared form is taken to reach a page.
- **Any other package** ships the face to a target only where a body holds a
  `.name` span, or a span already classed `rmn`, that the target's own
  renderer selects. A span inside a verse div, a code span or a code block is
  not selected. A raw `<span class="name">` is selected on the site and in
  Foundry, which read raw HTML, and is plain text in the book, which does not.
  Each string value of a note's frontmatter is read the same way, since a table
  can set that field on a page: `[Khelathu]{.name}` in a field ships the face,
  while `[Joe]{.name lang=en}`, which no renderer selects, or a field that only
  mentions `record.name` ships nothing. Frontmatter that cannot be parsed, and a
  body the renderer cannot read, ship the face wherever their text holds a mark,
  so the face is never missing where it is applied.

A note under a directory `skipDirectories` names, such as a template, never
ships the face. A server that rebuilds the site reads the notes again once one
is added, removed or written, so a change while it serves takes effect on the
next rebuild.
