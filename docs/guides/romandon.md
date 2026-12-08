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
  selected the same way. An unmarked name is a name in a tongue of the
  setting. A name marked with a language takes that language's part:
  `[Khelathu]{.name lang=khe}` carries `rmn` when `khe` is a language the
  package configuration declares under `languages`, other than English, and a
  name marked with any other language, such as `[Aachen]{.name lang=de}` or
  `[The Gate]{.name lang=en}`, takes no class, and nothing inside it is
  selected.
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
name. The forms come from three places:

- every form a note lists in `name` under a language code, every code but `en`;
- the `name` of every `data.register` row of a language note, except a row
  whose `tongue` is `translation`;
- every `data.words` entry whose class is `name`, with its modifiers, and its
  variants.

A form is matched by these rules:

- **Whole words only.** A word joined to another by an apostrophe or a hyphen is
  never cut: `Khelathi-born` is one word, and it is not the form `Khelathi`.
- **Case and apostrophe do not matter**, but the text must begin with a capital.
  A name in English prose is capitalized, so a form that is also an ordinary
  lowercase word, such as a name `Dun` beside "a dun horse", is selected only
  where it is written as a name.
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

### English words stay English

A people's English words are declared in `data.english` on its culture, folk or
polity note: the demonym, the adjective, the land, the plural, and the demonym
with `s` added. They are English words and are never selected, in prose, as the
whole text of a name span or an italic run, or inside a link. A word declared
both as a name form and in `data.english`, a people whose English word is its
own word unchanged, is English in body text and stays in the body face.

## What is never selected

- Verse, in a verse div or an inline verse.
- Code: a code span, a fenced block, and a raw `<code>`, `<pre>`, `<kbd>`,
  `<samp>`, `<script>`, `<style>` or `<button>` element.
- A link's address, an autolink, a bare URL such as
  `https://example.org/Khelathu` or `www.example.org/Khelathu`, and an email
  address.
- A Foundry enricher in the text, such as `@UUID[…]{Khelathu}`,
  `@Compendium[…]{…}` or `@Embed[…]`: the whole expression, its label
  included, is left as written, so Foundry still reads it as a link.
- A name span marked with a language the package configuration does not declare.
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
English word for a neighbouring people:

```yaml
# skill-khelathilng.md
data:
  register:
    - { name: Khelathi, tongue: khelathi }
    - { name: Khelathu, tongue: khelathi }
  words:
    - { form: sathra, class: n, gloss: river }

# lore-vilari.md
data:
  english: { demonym: Vilerian, reading: vih-LEER-ee-un }
```

This prose:

```markdown
The Khelathi legions crossed the _sathra_ into [Khelathu]{.name}, and
**Khelathu's** Vilerian traders fled.
```

renders on the website as:

```html
<p>
  The <span class="rmn">Khelathi</span> legions crossed the
  <em><span class="rmn">sathra</span></em> into <span class="name rmn">Khelathu</span>, and
  <strong><span class="rmn">Khelathu</span>’s</strong> Vilerian traders fled.
</p>
```

`Vilerian` is English and takes no class, and the possessive stays outside the
run.

## What each target writes

| Target  | A prose match or a citation | A marked span                               |
| ------- | --------------------------- | ------------------------------------------- |
| Site    | `<span class="rmn">`        | `rmn` added to the span's own `class`       |
| Foundry | `<span class="rmn">`        | `rmn` added to the span's own `class`       |
| Book    | `#book-romandon[…]`         | `#book-span` with `"rmn"` among its classes |

In the book, `book-span` passes a span carrying `rmn` through `book-romandon`, so
the book has one hook for every Rómandon run.

## The face

The [`romandon`](../configuration.md#romandon) section of the configuration
states the face for Rómandon text, Andika unless a package names another, and
the size factor it takes beside each body face, so that its lowercase letters
stand as high as the body text's. The build checks the section when it loads
the configuration and keeps its values; no target sets a face or a size from
them. A stylesheet sets the face through the `rmn` class, and a book template
through the `book-romandon` hook.
