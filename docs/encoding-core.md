---
shortcode: encodingcore
type: doc
name: { full: "Encoding text" }
texinfo:
  parent: homepage-root
  after: [guidesromandon]
---

# Encoding text

An encoding is a `doc` note for one language in one font. `enc=` resolves its
Address with `doc` as the default type. `data.language` names a configured
language, and `data.font` names its installed face. They supply a run's language
and font; contradictory explicit values are errors. `enc=default` keeps Roman
text and requires no encoding document.

Fonts publish named glyph codes in `fonts.json`. Encoding documents select
those codes in `data.mappings`; they do not copy font code tables.

## Exact sound encodings

Pronouncing Thalorna supplies the complete sound inventory and every Roman
spelling rule. A language note only selects a subset through
`data.sounds.letters`, a list of canonical guide spellings such as `[a, e, ai]`.
The registry supplies pronunciation and classification; the language does not
repeat them. Runtime inputs can also use complete guide rows, whose `letters`,
`ipa` and `kind` must agree with the guide. A language cannot add a
sound, change its spelling or pronunciation, or classify `y` as a vowel.
Knowing the guide is enough to pronounce any language's words.

The configured `languages.<key>.note` identifies the language note. An exact
encoding requires that note's explicit sound inventory. Missing inventories,
unknown sounds and altered spellings produce findings. Neither glyph names,
Roman character lists nor vocabulary provide a substitute inventory.

For example, a language selecting these three guide sounds states:

```yaml
sounds:
  letters: [a, i, ai]
```

Its encoding chooses exactly one form for each sound. Each mapping resolves
to one Unicode scalar: a visible glyph or that sound's shared invisible
character, published as a code by the selected font. A missing choice, two
sounds sharing an output, or a different sound's invisible character is an
error. A group sound needs its own form; the sequence of its component
vowels' glyphs is not a distinct form.

```yaml
type: doc
subType: reference
shortcode: examplesounds
name: { full: Example sound encoding }
data:
  language: example
  font: example-face
  mappings:
    a: LETTER_A
    i: LETTER_I
    ai: SOUND_AI
  rules:
    normalization: NFC
    matching: longest-first
    roundTrip: exact
```

The code names in this example stand for codes in the selected font's
manifest. `SOUND_AI` can resolve to the shared invisible form for /aɪ/.
Capital mappings such as `A: CAPITAL_A` are optional: case is not a sound.
Mappings for digits may also select font glyphs.

### Capital sounds

An exact sound encoding keeps the case of every capital sound it encodes. The
rule applies in all text, not only in a name span.

- A sound with its own capital mapping writes that capital glyph. The
  mapping `A: CAPITAL_A` writes `A` as `CAPITAL_A`.
- Any other capital sound writes the capital marker U+E014B before the sound's
  ordinary form. The marker draws nothing. A capital mapping that resolves to
  the ordinary form's character counts as no capital mapping.
- Each leading capital letter of the sound takes one marker. `Au` takes one
  marker before the /aʊ/ form, and `CH` takes two before the /tʃ/ form.
- Stress and tone follow the sound's form as usual. `Áuldalon` writes the
  marker, the /aʊ/ form and the stress character, in that order.
- A capital that follows a lowercase letter inside one sound, such as `sH`
  read as /ʃ/, is an error. The marker raises letters from the start of a
  sound, so it cannot write that spelling.

Decoding reverses the rule. Each marker raises one letter of the decoded text
that follows it, so `Au` and `Áu` come back with their capitals. A marker with
no letter after it is an error. The guide's diaeresis and hyphens are restored
across a marker, so `kaÜ` round-trips as written.

A name span reads the same capitals by the same rule, so a name encodes alike
inside and outside a span. A font that publishes U+E014B as a code of its own
keeps that meaning; the encoding then refuses a capital sound that has no
capital mapping.

### Extra numerals

A script can count in a base above ten. Its Roman text then needs numerals
beyond 0 to 9. A sound encoding lists those characters under
`rules.numerals` and maps each one to one glyph code. The code resolves to one
Unicode scalar, like a sound's form. A script that counts in sixteens writes
ten to fifteen as `@`, `#`, `$`, `%`, `^` and `&`:

```yaml
data:
  language: example
  font: example-face
  mappings:
    a: LETTER_A
    i: LETTER_I
    ai: SOUND_AI
    "0": DIGIT_0
    # … the digits 1 to 9 …
    "@": DIGIT_10
    "#": DIGIT_11
    $: DIGIT_12
    "%": DIGIT_13
    ^: DIGIT_14
    "&": DIGIT_15
  rules:
    normalization: NFC
    matching: longest-first
    roundTrip: exact
    numerals: ["@", "#", $, "%", ^, "&"]
```

Each listed numeral needs a mapping, and a mapped character outside the list is
an error. Numeral rows keep the checks on sound rows. Their outputs are
distinct from every other row's output. They cannot use a sound's shared
invisible character, standard punctuation or a structural control. A numeral is
one character. It is no letter, mark, digit, whitespace, hyphen, apostrophe or
literal marker. It cannot begin a standard punctuation row such as `.`, `/` or
`{`.

Two of the characters already have a meaning, and that meaning wins where it
applies:

- `#` followed by digits in a name span with a `lang` tag is the ordinal
  notation, so `#6` is still the ordinal 6. A `#` with no digits after it is the numeral. Outside a
  name span, `#6` is the numeral `#` followed by the digit 6, unless the
  encoding maps `#6` itself.
- `^` at the start of a line, or after another opening `^`, is the standard
  indentation row U+E0104. A `^` anywhere else is the numeral.

Only an exact sound encoding states `rules.numerals`. A logographic encoding
maps any source text it needs directly.

### Extra punctuation

A script can have punctuation of its own beyond the shared standard. One
example is a middle dot `·` that ends a verse unit inside a line of verse. The
poem's Roman text writes the mark where it falls, as in `razel nazu qu·`. A
sound encoding lists such characters under `rules.punctuation` and maps each
one to one glyph code. The code resolves to one Unicode scalar, like a sound's
form:

```yaml
data:
  language: example
  font: example-face
  mappings:
    a: LETTER_A
    # … one form for each sound and digit …
    ·: VERSE
  rules:
    normalization: NFC
    matching: longest-first
    roundTrip: exact
    punctuation: [·]
```

The encoder writes the glyph wherever the character appears, in prose and in
verse alike. Decoding reads the glyph back as the character, so the Roman text
returns unchanged.

Punctuation rows follow the rules for numeral rows. Each listed character needs
a mapping, and a mapped character outside both lists is an error. A punctuation
mark is one character. It is no letter, mark, digit, whitespace, hyphen,
apostrophe or literal marker, and it cannot begin a standard punctuation row
such as `.` or `/`. Its output is distinct from every other row's output and
is never a shared invisible character or a structural control. A character is
listed as a numeral or as punctuation, never both. `#` before digits in a name
span stays the ordinal notation, and `^` at the start of a line stays the
indentation row, as for numerals.

A listed mark is part of the text, unlike `rules.verse-marks`. That block
belongs to logographic and glyph-selection encodings, and it draws a glyph at
each stanza or canto end that the verse structure produces, with no character
in the source. Only an exact sound encoding states `rules.punctuation`.

### Executable rules

Sound encodings use only `normalization: NFC`, `matching: longest-first`,
optional `roundTrip: exact`, which is the default, and optional
`rules.numerals` and `rules.punctuation`. They omit `accepts`, `vowels` and additional rule blocks.
Their spellings, groups, marks and separators all follow the shared guide.

The encoder reads the longest **global guide token first**, then checks the
language's subset. Omitting /aɪ/ refuses `ai`; it does not reinterpret it as
/a/ followed by /i/. A diaeresis splits a vowel group, and an acute on a
second vowel both splits and stresses it. Thus `kau`, `kaü`, `káu` and `kaú`
retain their distinct readings. Graves retain their vowel quality, including
an acute above a grave. `y` is always consonantal; the guide's `iy` and `uy`
close on /j/ and do not group when a vowel follows the `y`.

A caron marks rising tone and a circumflex falling tone on the first letter
of held `aa`, `ii` or `uu`. Tone also marks stress unless an acute appears
elsewhere: `Kǎalara`, `Kâalara` and `Kǎalará` retain those distinct readings.
The codec records tone independently of an explicit acute; it adds no acute
for the stress implied by tone.

Stress uses the shared U+E0114 character after its sound. Authored hyphens use
the shared U+E0117 boundary character, including compound boundaries and
leading or trailing joining hyphens. Shared invisible sound characters use
U+E0118 through U+E0148. The registry exports `SHARED_SOUNDS`, keyed by IPA,
`SHARED_SOUND_CONTROLS` and `SHARED_SOUND_CODES` from
`engine/encoding-standard`. Rising and falling tone use U+E0149 and U+E014A.
The standard controls also hold two markers. The capital marker U+E014B
precedes each capital letter that has no capital glyph. A sound encoding writes
it in all text, as [Capital sounds](#capital-sounds) describes. Other encodings
write it in the name notation of a span with a `lang` tag. The ordinal marker
U+E014C precedes a number the script has no distinct ordinal form for, in that
name notation. Neither draws anything. A sound
encoding can declare its own ordinal form as a mapping named `#6`.
`SHARED_SOUND_CODES` maps all sound aliases and `STRESS`, `SHORT`,
`COMPOUND_BOUNDARY`, `TONE_RISING` and `TONE_FALLING` to their allocated
characters. Each sound’s
`code` is its stable shared alias, such as `SOUND_AI`, `SOUND_A_GRAVE` or
`SOUND_CATCH`; sound encodings include these names in their selected font code
table. A font that publishes one of these names uses the allocated character.

### The diaeresis by rule

Decoding reverses the pair's selected forms directly, without a lexicon. It
writes each sound's guide spelling, inserts a diaeresis between vowels where
needed to avoid a different guide group, and inserts a hyphen where required
between other sound boundaries. Separate /s/ and /h/ read `s-h`; /ʃ/ reads
`sh`. An acute that already splits a vowel group needs no added diaeresis.
Literal code spans receive no spelling marks.

Directly typed native text without invisible characters decodes to its
plain sound skeleton. Vocabulary never supplies missing sounds or changes
that reading. Language-aware APIs use this same direct codec for sound
encodings; lexical native writings do not override its sound choices.

## Logographic encodings

A logographic encoding explicitly states `rules.roundTrip: none`. It makes no
round-trip promise. A sign can have several registered readings, and decoding
returns all distinct readings in authored order, written `[sun | day]` in the
text API. A single reading stays plain. This includes both mapping aliases
and readings registered in the language's lexical native writings.

Logographic mappings may write a code sequence or an empty sequence. Native
words, composed forms and grammatical endings supply their registered signs.
The longest matching native writing is selected; all readings of that writing
are returned. An unregistered sign in a codes-only script becomes literal
`⟦codes⟧` with a finding. The decoder does not recover missing sounds from
vocabulary skeletons.

The encoding note's `rules.word-spaces` is `space` by default and `none` for a
script whose signs sit side by side. With `none`, a run of Roman whitespace,
including tabs and line breaks, is a word separator that writes nothing, so
`ho jing` writes its two signs side by side; the note states no
`word-separators`, which would write a space. Every other encoding, codage
included, writes one space for a whitespace run. Decoding with a lexicon puts a
space after each word and around marks as a spaced script does: before a word,
literal or opening mark that follows a word, literal or closing mark, and on
both sides of `—` and a verse `/`. A literal span reads as one more word, and
whitespace in the native text is a word boundary. Verse line and stanza marks,
punctuation and literal codage are the same in both.

Additional logographic glyph-selection rules use the closed vocabulary in
[the encoding note reference](reference/note-types.md#doc). `accepts` lists
source characters or ranges; `vowels` supplies glyph-selection categories.
`contextual-mappings` takes `{match, emit, after?, before?, at?}` with at least
one condition. `after` is one exact NFC letter, `vowel` or `consonant`;
`before` is `vowel` or `consonant`; `at` is `start`, `end` or `line-start`.
Conditions combine, and equal-length matches retain authored order. These
select writings, never a language's pronunciation. `word-separators` writes
source dividers as shared spaces. Structural punctuation cannot be a divider.

The language key `zxx` identifies literal codage, not an invented language.
Its mappings are empty, and `⟦CODE⟧` reads the selected font's codes without a
language sound inventory.

### Explicit stress on grave vowels

Logographic and template glyph-selection mappings can use an NFC grave vowel
followed by a combining acute as a source: `à́`, `ì́`, `ò́` or `ù́`, including
their capital forms. Declare `rules.stress`, permit grave accents through
`rules.grave-accent.allowed`, and include the plain vowel in `vowels`. The
font publishes `SHORT` as U+E0116 and the declared stress modifier as U+E0114.
The accepted characters include the grave vowel and combining acute.

Declare both the plain and grave vowel mappings. The grave vowel emits the
plain vowel’s glyph followed by `SHORT`; the stressed grave vowel emits that
same sequence followed by the stress modifier. For example, if `a` maps to
`ANKRON_MIN`, `à` maps to `[ANKRON_MIN, SHORT]` and `à́` maps to
`[ANKRON_MIN, SHORT, STRESS]`. The grave preserves vowel quality and the acute
marks stress. Other acute-vowel mapping sources are single code points.

## Conversion API

The pure engine works in browsers and Node and opens no files. Callers supply
a prepared definition containing the executable fields, font codes and the
language's declared guide subset. `encodingsFromRecords` prepares these
definitions in the content build; a browser can read the serialized definition:

```js
import {
  compileEncoding,
  encodePieces,
  encodeText,
  decodeText,
} from "@heroiclands/package-build/engine/encoding";

const { data, codes, sounds } = encodingDefinition;
const encoding = compileEncoding(data, {
  codes,
  sounds,
  name: "demo-note-doc-examplesounds",
});
const native = encodeText(encoding, roman);
const reading = decodeText(encoding, native);
const pieces = encodePieces(encoding, roman);
```

`sounds` is required for exact sound encodings and omitted for logographs and
literal codage. `validateGuideSounds(letters)` checks inventory entries against
the shared registry and returns finding messages. Consumer guards read the
actual guide's `data.sounds.letters` at runtime before checking pair coverage.

`validateSource` applies the same guide and coverage checks for sound
encodings. For logographs it checks source spelling and literal syntax while
allowing registered native writings to provide mapping coverage.

The prepared `data` excludes note metadata, including `data.script`. Only
executable fields belong in the compiler's `data`: language, font,
mappings, rules, and the logographic options accepts and vowels. `compileRows`
is an internal execution entry for generic conformance fixtures, not an
authored language or encoding format.

`encodeText` and `decodeText` return strings. Unknown input throws
`EncodingError` with no partial text. Its `offset` is a zero-based UTF-16
position; `line` and `column` are one-based, with columns counting code points.
Schema errors expose their `key`. NFC normalization preserves authored error
positions. `encodePieces` returns `{from, to, start, end, row}`; optional
`start` and `end` bounds retain source context and cannot split a combining
sequence.

The converter's format-2 encoding definitions contain `{data, codes, sounds}`
for sound pairs. Build-side resolution reads `sounds` from the configured
language note and transports it with the definition. Browser compilation
validates the same subset and mappings, without Node dependencies or files.

## Shared punctuation and literals

Every encoding uses the standard punctuation, verse and name controls.
`‼` closes an imperative and `!` an exclamation. Outside literal markers,
Unicode Zs and U+0009 through U+000D normalize to one word separator: one
space, or nothing when the note declares `rules.word-spaces: none`.

`⟦…⟧` contains font codes or strict `U+XXXX` scalars: four to six uppercase
hex digits, with no surrogates. Whitespace between codes writes nothing.
Literal payload occurrences of the opening, closing or escape control are
quoted with U+E0115. Unknown codes, malformed escapes, nested markers and
unmatched markers are errors.

`\/` writes the U+E010F literal-slash mark; `/` writes the distinct U+E010C
verse-line mark. `{verse: true}` handles line, stanza and canto structure.
The encoder receives `***` for a canto and decodes U+E010E to `***` followed
by a newline. The renderer writes a boundary after every content line.

### Verse marks

A stanza end writes the invisible stanza control U+E010D and a canto end the
invisible canto control U+E010E, so by default neither draws anything. A
logographic or glyph-selection encoding gives either end a visible glyph with
`rules.verse-marks`, naming glyph codes of its selected font exactly as its
mappings do:

```yaml
rules:
  normalization: NFC
  matching: longest-first
  roundTrip: none
  verse-marks:
    stanza: SINGLE_DIVIDER
    canto: DOUBLE_DIVIDER
```

A verse stanza end then draws the stanza glyph immediately before U+E010D,
and a verse canto end draws the canto glyph immediately before U+E010E,
whether the canto is written `***` on its own line or as a verse div's canto
heading. The control still follows the glyph, so verse structure, stanza
labels and canto headings are unchanged.

A canto end draws only the canto glyph, never the stanza glyph beside it.
Boundaries with no text between them form one run, and each run draws one
mark:

| Verse source                                   | Native output                  |
| ---------------------------------------------- | ------------------------------ |
| a stanza end                                   | stanza glyph, U+E010D          |
| a canto end                                    | canto glyph, U+E010E           |
| a stanza end, then a canto end                 | U+E010D, canto glyph, U+E010E  |
| two stanza ends, such as `//` and a blank line | stanza glyph, U+E010D, U+E010D |
| two `***` lines with only blank lines between  | canto glyph, U+E010E, U+E010E  |

A verse div's canto heading always follows a blank line, so its stanza end
writes the bare U+E010D, as does a blank line directly after the heading. The
run draws the canto glyph alone. In a run of stanza ends without a canto, the
first draws the stanza glyph and the rest write bare U+E010D; in a run of
`***` lines, the first draws the canto glyph and the rest write bare U+E010E.
A `***` line in prose, outside `{verse: true}`, writes the bare canto control
and draws nothing.

Each glyph and its control is one boundary output: the stanza glyph followed
by U+E010D decodes to the blank line between stanzas, and the canto glyph
followed by U+E010E decodes to `***` and a newline. A bare U+E010E decodes to
`***` and a newline as well, since prose and a canto run write it. A bare
U+E010D of an encoding with a stanza glyph decodes to the blank line only
directly after a verse control or directly before a stanza or canto output, so
a run decodes to the same Roman text as the encoding without marks gives. A
bare U+E010D alone between content is not output of the encoding, and decoding
refuses it at its position. The same glyph in prose, with no control after it,
is an ordinary character: it decodes through whatever mapping writes it, and is
refused like any unmapped sign when no mapping does.

Either entry may be stated alone; the other end keeps its bare control. A
stanza end beside a canto end writes the bare control even when only `stanza`
is stated, so that run draws nothing. The
block names at least one entry, each one glyph code the selected font
publishes, and that code resolves to a visible character, never whitespace, a
combining mark, a format or default-ignorable character, or a structural
control. An unknown code, an empty block or
any other key is an `encoding.definition-invalid` finding at the offending
key. Sound encodings follow the shared guide and state only the
[executable rules](#executable-rules), and a `zxx` encoding writes literal
codage, so neither states `verse-marks`. An encoding without the block writes exactly the
bare controls.
