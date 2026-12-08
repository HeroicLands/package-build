---
shortcode: referencediagnosticrules
name: { full: "Diagnostic rules" }
type: doc
subType: reference
texinfo:
  parent: homepage-root
---

# Diagnostic rules

The rule code identifies a diagnostic independently of its wording.

| Rule                                        | Meaning                                                                                                        |
| ------------------------------------------- | -------------------------------------------------------------------------------------------------------------- |
| `affiliation.office-holder-address`         | An office holder names a being address.                                                                        |
| `affiliation.office-holder-date-day`        | A holder date has a day that can be ordered.                                                                   |
| `affiliation.office-holder-date-order`      | A holder's term ends no earlier than it starts.                                                                |
| `affiliation.office-holder-date-unresolved` | A holder date can be resolved.                                                                                 |
| `affiliation.office-holder-deceased`        | A deceased being does not hold an office currently.                                                            |
| `affiliation.office-holder-overlap`         | Uncontested terms for an office do not overlap.                                                                |
| `affiliation.office-holder-secret`          | An office roster does not expose a secret member.                                                              |
| `affiliation.office-holder-unresolved`      | An office holder resolves to a being.                                                                          |
| `affiliation.office-rung-missing`           | An office that declares heldBy names a whole-number rung.                                                      |
| `affiliation.office-rung-undeclared`        | An office's heldBy rung is declared in the affiliation's ranks.                                                |
| `affiliation.rank-excluded-missing`         | An affiliation declares an excluded rung at level 0.                                                           |
| `affiliation.rank-floor-missing`            | An affiliation declares its excluded and member rungs.                                                         |
| `affiliation.rank-level-duplicate`          | Each rung on a ladder has a distinct level.                                                                    |
| `affiliation.rank-member-missing`           | An affiliation declares a member rung at level 1.                                                              |
| `affiliation.standing-body-address`         | An affiliation key is a complete Address.                                                                      |
| `affiliation.standing-body-duplicate`       | A being holds one membership per body.                                                                         |
| `affiliation.standing-body-type`            | An affiliation key names an affiliation note.                                                                  |
| `affiliation.standing-body-unresolved`      | An affiliation key resolves in the package or its dependencies.                                                |
| `affiliation.standing-office-blank`         | A standing's office names a post from the body's offices.                                                      |
| `affiliation.standing-office-no-roster`     | A standing names an office only in a body that declares offices.                                               |
| `affiliation.standing-office-shape`         | A standing's office is a post name or a list of post names.                                                    |
| `affiliation.standing-office-unlisted`      | A standing's office is one the body's governance names.                                                        |
| `affiliation.standing-rank-invalid`         | A standing's rank is a whole number on the body's own ladder.                                                  |
| `affiliation.standing-rank-missing`         | A member without a declared office states a rank.                                                              |
| `affiliation.standing-rank-no-ladder`       | A standing states a rank only in a body that declares a rank ladder.                                           |
| `affiliation.standing-rank-unconferred`     | A standing's rank is a level its body confers.                                                                 |
| `affiliation.standings-map`                 | A being's affiliations are a map from affiliation address to standing.                                         |
| `appearance.feature-age`                    | An extra feature describes a physical mark and not an apparent-age reading.                                    |
| `appearance.feature-behaviour`              | An extra feature describes a physical mark and not behaviour, manner or temperament.                           |
| `appearance.feature-complexion`             | An extra feature leaves a skin condition to the appearance's complexion field.                                 |
| `appearance.feature-eye-colour`             | An extra feature leaves the eye colour to the appearance's eye colour field.                                   |
| `appearance.feature-gear`                   | An extra feature describes a physical mark and not gear, clothing or a weapon.                                 |
| `appearance.feature-hair-colour`            | An extra feature leaves the hair colour to the appearance's hair colour field.                                 |
| `appearance.feature-handedness`             | An extra feature describes a physical mark and not handedness.                                                 |
| `appearance.feature-impression`             | An extra feature describes a physical mark and not an impression.                                              |
| `appearance.feature-punctuation`            | An extra feature is a short plain description with no punctuation beyond hyphens and apostrophes inside words. |
| `appearance.feature-skin-colour`            | An extra feature leaves the skin colour to the appearance's skin colour field.                                 |
| `appearance.feature-sterility`              | An extra feature describes a physical mark and not sterility.                                                  |
| `appearance.feature-voice`                  | An extra feature describes a physical mark and not a voice or speech.                                          |
| `appearance.profile-shape`                  | An appearance profile has the shape of keys, maps and ranges it declares.                                      |
| `appearance.profile-subtype`                | An appearance profile belongs to a note of the profile subtype.                                                |
| `appearance.profile-value`                  | An appearance profile's words, weights and ranges are ones it admits.                                          |
| `art.address-malformed`                     | An image address has the complete canonical shape.                                                             |
| `art.address-missing`                       | An image declares its address.                                                                                 |
| `art.ai-invalid`                            | ai must be a boolean                                                                                           |
| `art.ai-source-type-conflict`               | ai conflicts with digitalSourceType                                                                            |
| `art.ai-xmp-ambiguous`                      | ai: multiple XMP packets cannot carry an unambiguous declaration                                               |
| `art.ai-xmp-boolean`                        | ai: expected a boolean XMP value                                                                               |
| `art.ai-xmp-duplicate`                      | ai: duplicate XMP properties                                                                                   |
| `art.ai-xmp-parent`                         | AI belongs to an RDF Description.                                                                              |
| `art.ai-xmp-shape`                          | AI uses an allowed XMP value shape.                                                                            |
| `art.alternative-address-invalid`           | The non-AI alternative uses a complete image or icon address.                                                  |
| `art.alternative-not-human`                 | The named alternative is explicitly non-AI.                                                                    |
| `art.alternative-required`                  | An AI-generated master names a non-AI alternative.                                                             |
| `art.alternative-self-reference`            | A master cannot name itself as its non-AI alternative.                                                         |
| `art.alternative-xmp-duplicate`             | nonAiAlternative: duplicate XMP properties                                                                     |
| `art.alternative-xmp-malformed`             | nonAiAlternative: malformed XMP                                                                                |
| `art.alternative-xmp-parent`                | Non-AI alternative belongs to an RDF Description.                                                              |
| `art.alternative-xmp-shape`                 | Non-AI alternative uses an allowed XMP value shape.                                                            |
| `art.composition-address-invalid`           | A composition layer names a complete image or icon address.                                                    |
| `art.composition-component-duplicate`       | A composition component has a unique address.                                                                  |
| `art.composition-component-missing`         | A composition names an existing component.                                                                     |
| `art.composition-component-nested`          | A composition component is a source without its own recipe.                                                    |
| `art.composition-integer-invalid`           | Composition dimensions and positions are safe integers within their bounds.                                    |
| `art.composition-kernel-unknown`            | A composition layer names a supported resampling kernel.                                                       |
| `art.composition-key-required`              | Each required composition key is present.                                                                      |
| `art.composition-key-unknown`               | Each composition key is recognized.                                                                            |
| `art.composition-layer-count`               | A composition contains the allowed number of layers.                                                           |
| `art.composition-layer-duplicate`           | A composition names each layer address once.                                                                   |
| `art.composition-layer-outside`             | Each composition layer fits inside the canvas.                                                                 |
| `art.composition-object-invalid`            | Each composition and layer is an object.                                                                       |
| `art.composition-pixel-limit`               | Composition canvas and layers stay within the pixel limit.                                                     |
| `art.composition-recipe-json`               | An embedded composition contains valid JSON.                                                                   |
| `art.composition-recipe-unsupported`        | The composition recipe names a supported algorithm.                                                            |
| `art.composition-self-reference`            | A composition cannot use itself as a component.                                                                |
| `art.composition-xmp-attribute`             | composition: use one JSON text element, not an attribute                                                       |
| `art.composition-xmp-duplicate`             | composition: duplicate XMP properties                                                                          |
| `art.composition-xmp-malformed`             | composition: malformed XMP                                                                                     |
| `art.composition-xmp-namespace`             | composition: property has the wrong namespace                                                                  |
| `art.composition-xmp-parent`                | composition: property must belong to an RDF Description                                                        |
| `art.composition-xmp-shape`                 | composition: property accepts JSON text only                                                                   |
| `art.created-value-invalid`                 | The created field is a non-empty string.                                                                       |
| `art.creator-credit-duplicate`              | The creator credit occurs at most once when retained.                                                          |
| `art.creator-credit-unpreservable`          | The creator credit can be retained without losing details.                                                     |
| `art.creator-invalid`                       | creator must be a non-empty list of non-empty strings                                                          |
| `art.creator-public-ambiguous`              | creator: public credits require one unambiguous list of text entries                                           |
| `art.dependency-master-mismatch`            | A dependency master's metadata matches its pinned artwork index.                                               |
| `art.dependency-master-unindexed`           | A dependency master appears in its pinned artwork index.                                                       |
| `art.derivative-alternative-forbidden`      | A derivative does not repeat its master alternative.                                                           |
| `art.derivative-composition-private`        | A derivative does not disclose the private composition.                                                        |
| `art.derivative-field-absent-on-master`     | Repeated derivative metadata is carried by its master.                                                         |
| `art.derivative-field-forbidden`            | field cannot be repeated                                                                                       |
| `art.derivative-field-mismatch`             | Repeated derivative metadata agrees with its master.                                                           |
| `art.derivative-from-mismatch`              | A derivative names its master address.                                                                         |
| `art.derivative-generation-forbidden`       | field is generation detail and is never repeated on a derivative                                               |
| `art.derivative-marker-invalid`             | A derivative marker has the required true value.                                                               |
| `art.derivative-marker-missing`             | A WebP or JPEG is marked as a derivative.                                                                      |
| `art.derivative-master-missing`             | A derivative has a master among the checked files.                                                             |
| `art.derivative-note-missing`               | Derivative note fields identify an indexed note.                                                               |
| `art.derivative-note-name-mismatch`         | A derivative name agrees with its indexed note.                                                                |
| `art.derivative-note-private`               | Derivative note fields identify a public note.                                                                 |
| `art.derivative-note-selection-mismatch`    | A derivative primary note agrees with the note naming the image.                                               |
| `art.derived-from-value-invalid`            | The derived from field is a non-empty string.                                                                  |
| `art.description-value-invalid`             | The description field is a non-empty string.                                                                   |
| `art.digital-source-type-value-invalid`     | The digital source type field is a non-empty string.                                                           |
| `art.former-names-invalid`                  | formerNames must be a non-empty list of distinct non-empty strings                                             |
| `art.generation-xmp-duplicate-attributes`   | generation metadata: duplicate XMP attributes                                                                  |
| `art.generation-xmp-malformed`              | generation metadata: malformed XMP                                                                             |
| `art.generator-invalid`                     | generator must be a JSON object written as a string                                                            |
| `art.identifier-address-mismatch`           | An image identifier agrees with its address.                                                                   |
| `art.jpeg-derived-from`                     | A JPEG names its master address.                                                                               |
| `art.jpeg-foreign-metadata`                 | A JPEG carries no foreign metadata.                                                                            |
| `art.jpeg-marker-invalid`                   | invalid JPEG marker                                                                                            |
| `art.jpeg-metadata-forbidden`               | A JPEG carries only the allowed metadata fields.                                                               |
| `art.jpeg-segment-length`                   | invalid JPEG segment length                                                                                    |
| `art.jpeg-segment-truncated`                | truncated JPEG segment                                                                                         |
| `art.jpeg-signature-missing`                | not a JPEG                                                                                                     |
| `art.jpeg-xmp-duplicate`                    | multiple JPEG XMP packets                                                                                      |
| `art.kind-value-invalid`                    | The kind field is a non-empty string.                                                                          |
| `art.license-value-invalid`                 | The license field is a non-empty string.                                                                       |
| `art.master-address-duplicate`              | Each original master has a unique address.                                                                     |
| `art.master-role-unselected`                | Master dimensions select a supported role.                                                                     |
| `art.name-value-invalid`                    | The name field is a non-empty string.                                                                          |
| `art.png-chunk-crc`                         | Each PNG chunk passes its CRC check.                                                                           |
| `art.png-chunk-truncated`                   | PNG chunk is truncated                                                                                         |
| `art.png-derived-marker`                    | A PNG master is not marked as a derivative.                                                                    |
| `art.png-iend-missing`                      | PNG has no IEND chunk                                                                                          |
| `art.png-signature-missing`                 | not a PNG: the signature is missing                                                                            |
| `art.png-text-keyword-invalid`              | A PNG text keyword has valid syntax.                                                                           |
| `art.png-xmp-rewrite-ambiguous`             | PNG metadata writes require at most one XMP packet.                                                            |
| `art.primary-note-malformed`                | The primary note address has the complete canonical shape.                                                     |
| `art.primary-note-missing`                  | The primary note exists in the content index.                                                                  |
| `art.primary-note-name-mismatch`            | The artwork name agrees with the named primary note.                                                           |
| `art.primary-note-selection-mismatch`       | The primary note agrees with the note naming the picture.                                                      |
| `art.processing-value-invalid`              | The processing field is a non-empty string.                                                                    |
| `art.prompt-value-invalid`                  | The prompt field is a non-empty string.                                                                        |
| `art.referenced-master-missing`             | A referenced indexed picture has its original available.                                                       |
| `art.rights-credit-duplicate`               | The rights credit occurs at most once when retained.                                                           |
| `art.rights-credit-unpreservable`           | The rights credit can be retained without losing details.                                                      |
| `art.rights-value-invalid`                  | The rights field is a non-empty string.                                                                        |
| `art.role-value-invalid`                    | The role field is a non-empty string.                                                                          |
| `art.slot-size`                             | A picture fits the dimensions required by its slot.                                                            |
| `art.software-value-invalid`                | The software field is a non-empty string.                                                                      |
| `art.source-type-invalid`                   | The digital source type is a supported token or full URI.                                                      |
| `art.source-type-xmp-conflict`              | The source type does not combine an RDF resource and text.                                                     |
| `art.source-type-xmp-duplicate`             | digitalSourceType: duplicate XMP properties                                                                    |
| `art.source-type-xmp-parent`                | Digital source type belongs to an RDF Description.                                                             |
| `art.source-type-xmp-shape`                 | Digital source type uses an allowed XMP value shape.                                                           |
| `art.source-type-xmp-uri`                   | digitalSourceType: expected a URI                                                                              |
| `art.source-value-invalid`                  | The source field is a non-empty string.                                                                        |
| `art.standard-text-mismatch`                | XMP and standard text agree.                                                                                   |
| `art.standard-text-missing`                 | A PNG carries standard text for its XMP metadata.                                                              |
| `art.subject-invalid`                       | An original declares a subject from the supported list.                                                        |
| `art.subject-other-description`             | An original with subject other describes its subject.                                                          |
| `art.subject-xmp-duplicate`                 | The XMP packet declares a single subject.                                                                      |
| `art.subject-xmp-malformed`                 | The subject declaration is valid XMP.                                                                          |
| `art.subject-xmp-parent`                    | Subject belongs to an RDF Description.                                                                         |
| `art.subject-xmp-shape`                     | Subject uses an allowed XMP value shape.                                                                       |
| `art.svg-input-type`                        | an SVG is given as text or bytes                                                                               |
| `art.svg-metadata-duplicate`                | An SVG contains at most one hl-provenance metadata element.                                                    |
| `art.svg-metadata-element-invalid`          | The hl-provenance ID is on an SVG metadata element.                                                            |
| `art.svg-root-invalid`                      | The SVG root element is svg.                                                                                   |
| `art.svg-root-missing`                      | the SVG has no root element                                                                                    |
| `art.svg-root-prefixed`                     | An SVG has an unprefixed root element.                                                                         |
| `art.svg-utf8-invalid`                      | the SVG is not valid UTF-8                                                                                     |
| `art.title-value-invalid`                   | The title field is a non-empty string.                                                                         |
| `art.webp-chunk-header-truncated`           | a WebP chunk header is truncated                                                                               |
| `art.webp-chunk-truncated`                  | Each WebP chunk fits inside the file.                                                                          |
| `art.webp-generation-xmp-ambiguous`         | generation metadata: ambiguous WebP XMP packets                                                                |
| `art.webp-primary-chunk-invalid`            | a WebP with no VP8X header must start with a VP8 or VP8L image chunk                                           |
| `art.webp-riff-size`                        | the WebP RIFF size is wrong                                                                                    |
| `art.webp-signature-missing`                | not a WebP: the RIFF/WEBP signature is missing                                                                 |
| `art.webp-xmp-rewrite-ambiguous`            | WebP metadata writes require at most one XMP packet.                                                           |
| `art.xml-character-invalid`                 | Text uses characters XML can represent.                                                                        |
| `art.xmp-field-missing`                     | XMP contains the field declared in standard text.                                                              |
| `art.xmp-packet-missing`                    | An image contains its required XMP metadata.                                                                   |
| `being.age-disagrees-with-born`             | A being's stated age agrees with the age its birth date computes.                                              |
| `being.occupation-note-type`                | An occupation note names a being of the npc subtype.                                                           |
| `calendar.calendar-field-placement`         | Calendar calendar field placement.                                                                             |
| `calendar.date-outside`                     | A canonical date falls within the requested calendar.                                                          |
| `calendar.date-outside-era`                 | A date falls within the requested calendar era.                                                                |
| `calendar.date-unprintable`                 | A canonical date can be expressed in the requested calendar.                                                   |
| `calendar.default-invalid`                  | Calendar default invalid.                                                                                      |
| `calendar.epoch-canonical`                  | Calendar epoch canonical.                                                                                      |
| `calendar.epoch-invalid`                    | A calendar epoch is a canonical year and day.                                                                  |
| `calendar.epoch-required`                   | Calendar epoch required.                                                                                       |
| `calendar.epoch-specific-day`               | Calendar epoch specific day.                                                                                   |
| `calendar.era-ambiguous`                    | A referenced calendar era resolves uniquely.                                                                   |
| `calendar.era-before-required`              | A calendar has exactly one era before its epoch.                                                               |
| `calendar.era-duplicate`                    | Calendar era duplicate.                                                                                        |
| `calendar.era-end-explicit`                 | An era ends at the start of the next era.                                                                      |
| `calendar.era-first-required`               | A calendar has exactly one era starting at year one.                                                           |
| `calendar.era-label-slot`                   | Calendar era label slot.                                                                                       |
| `calendar.era-start-duplicate`              | Calendar eras have distinct starting years.                                                                    |
| `calendar.era-start-invalid`                | An era starts at a positive whole year or before the epoch.                                                    |
| `calendar.era-start-range`                  | An era starts within the supported day range.                                                                  |
| `calendar.eras-overlap`                     | A date resolves to at most one era in a calendar.                                                              |
| `calendar.eras-required`                    | Calendar eras required.                                                                                        |
| `calendar.format-adjacent-numeric`          | Adjacent numeric fields are unambiguous.                                                                       |
| `calendar.format-day-required`              | A standard format identifies a day.                                                                            |
| `calendar.format-display`                   | Calendar format display.                                                                                       |
| `calendar.format-empty-group`               | Calendar format groups are nonempty.                                                                           |
| `calendar.format-era-required`              | A year in an era has an era label.                                                                             |
| `calendar.format-name`                      | Calendar format name.                                                                                          |
| `calendar.format-unclosed`                  | Calendar format groups close.                                                                                  |
| `calendar.format-unmatched`                 | Calendar format closing delimiters match.                                                                      |
| `calendar.format-unsupported-token`         | Standard format tokens are readable.                                                                           |
| `calendar.format-year-required`             | A standard format identifies the year.                                                                         |
| `calendar.formats-required`                 | Calendar formats required.                                                                                     |
| `calendar.human-era-ambiguous`              | A named date identifies one matching era.                                                                      |
| `calendar.human-era-required`               | A named date supplies an era when necessary.                                                                   |
| `calendar.human-era-unknown`                | A named date identifies a declared era.                                                                        |
| `calendar.human-month-ambiguous`            | A named date identifies one matching month.                                                                    |
| `calendar.human-month-missing`              | A named day identifies a month in the calendar.                                                                |
| `calendar.human-year-conflict`              | Calendar year and era year identify the same year.                                                             |
| `calendar.human-year-range`                 | A named date has a positive year inside its era.                                                               |
| `calendar.marker-duplicate`                 | Reckoning markers are unique.                                                                                  |
| `calendar.marker-invalid`                   | Reckoning markers use uppercase letters and digits.                                                            |
| `calendar.month-sum`                        | Calendar month sum.                                                                                            |
| `calendar.months-required`                  | Calendar months required.                                                                                      |
| `calendar.moon-duplicate`                   | A package states one moon.                                                                                     |
| `calendar.moon-specific-day`                | Calendar moon specific day.                                                                                    |
| `calendar.moon-year-required`               | Calendar moon year required.                                                                                   |
| `calendar.named-day-duplicate`              | Named days have distinct positions.                                                                            |
| `calendar.named-day-range`                  | Calendar named day range.                                                                                      |
| `calendar.parent-conflict`                  | Calendar parent conflict.                                                                                      |
| `calendar.reference-ambiguous`              | A calendar reference identifies one calendar.                                                                  |
| `calendar.reference-missing`                | A calendar reference identifies a declared calendar.                                                           |
| `calendar.season-order`                     | Calendar season order.                                                                                         |
| `calendar.season-range`                     | Season starts fall within the year.                                                                            |
| `calendar.world-fact-placement`             | Calendar world fact placement.                                                                                 |
| `calendar.year-duplicate`                   | A package states one year.                                                                                     |
| `config.boolean`                            | A configured switch is a boolean.                                                                              |
| `config.build-target`                       | A build target names a script or is a mapping.                                                                 |
| `config.command-list`                       | A suite command names a program and its arguments.                                                             |
| `config.container-name`                     | A container name uses valid characters.                                                                        |
| `config.converter-data`                     | Converter data names a JSON artifact in the build stage.                                                       |
| `config.derived-manifest-field`             | Derived manifest fields are not declared.                                                                      |
| `config.document-mapping`                   | A configuration document is a mapping.                                                                         |
| `config.exception-address`                  | An exception declares a valid address pattern.                                                                 |
| `config.exception-incomplete`               | All exception-checking stages complete before the audit.                                                       |
| `config.exception-reason`                   | An exception gives its reason.                                                                                 |
| `config.exception-rule`                     | An exception declares a valid rule code.                                                                       |
| `config.exception-shape`                    | An exception declares exactly the required fields.                                                             |
| `config.exception-unknown-rule`             | An exception names a registered rule.                                                                          |
| `config.exception-unmatched`                | An exception address matches a note.                                                                           |
| `config.exception-unused`                   | An exception suppresses a finding.                                                                             |
| `config.file-unreadable`                    | The configuration file can be read.                                                                            |
| `config.finite-number`                      | A configured number is finite.                                                                                 |
| `config.homepage-base`                      | The homepage matches the configured site base.                                                                 |
| `config.homepage-package-path`              | The homepage path matches the content package.                                                                 |
| `config.homepage-required`                  | The package declares a homepage.                                                                               |
| `config.homepage-url`                       | The package homepage is an absolute URL.                                                                       |
| `config.list`                               | A configured list has list form.                                                                               |
| `config.mapping`                            | A configured mapping has mapping form.                                                                         |
| `config.nonempty-string`                    | A required string is not empty.                                                                                |
| `config.number`                             | A configured numeric value is a number.                                                                        |
| `config.positive-integer`                   | A configured positive integer is at least one.                                                                 |
| `config.prose-rules`                        | The prose lint rule selection is recognized.                                                                   |
| `config.prose-threshold`                    | The prose lint threshold is within its allowed range.                                                          |
| `config.rule-reference`                     | The published diagnostic reference matches the registry.                                                       |
| `config.score-band-empty`                   | A score band declares a minimum or maximum.                                                                    |
| `config.score-band-order`                   | A score band's minimum does not exceed its maximum.                                                            |
| `config.shadowed-configuration`             | The selected configuration belongs to the intended repository.                                                 |
| `config.string`                             | A configured string value is a string.                                                                         |
| `config.texinfo-index-empty`                | A Texinfo index names at least one page.                                                                       |
| `config.texinfo-output-duplicate`           | Each Texinfo output name is unique.                                                                            |
| `config.texinfo-output-name`                | A Texinfo output name has the required form.                                                                   |
| `config.texinfo-page-duplicate`             | A Texinfo page is listed once.                                                                                 |
| `config.texinfo-page-path`                  | A Texinfo page is a relative Markdown path.                                                                    |
| `config.texinfo-source`                     | The Texinfo source is a relative folder.                                                                       |
| `config.unknown-key`                        | A configuration mapping uses recognized keys.                                                                  |
| `config.yaml-alias-limit`                   | YAML alias expansion stays within the safety limit.                                                            |
| `config.yaml-ambiguous-alias`               | A YAML anchor or alias is unambiguous.                                                                         |
| `config.yaml-collection-key`                | A YAML mapping key is scalar.                                                                                  |
| `config.yaml-collection-tag`                | A YAML collection tag matches its collection.                                                                  |
| `config.yaml-conversion`                    | A YAML document can be converted to configuration data.                                                        |
| `config.yaml-directive`                     | A YAML directive is recognized.                                                                                |
| `config.yaml-duplicate-key`                 | A YAML mapping has unique keys.                                                                                |
| `config.yaml-flow-indentation`              | A YAML flow collection is indented consistently.                                                               |
| `config.yaml-merge-source`                  | A YAML merge source is a mapping.                                                                              |
| `config.yaml-object-key`                    | A YAML scalar mapping key does not resolve to an object.                                                       |
| `config.yaml-syntax`                        | The configuration has valid YAML syntax.                                                                       |
| `config.yaml-tag`                           | A YAML tag can be resolved.                                                                                    |
| `config.yaml-unresolved-alias`              | A YAML alias names a preceding anchor.                                                                         |
| `content.address-anchor`                    | An address field accepts only its declared anchor shape.                                                       |
| `content.address-entry-list`                | An address-containing entries field is a list.                                                                 |
| `content.address-invalid`                   | An address uses an accepted format.                                                                            |
| `content.address-list`                      | A list field contains addresses.                                                                               |
| `content.address-map`                       | An address-keyed field is a map.                                                                               |
| `content.address-note-system`               | A language reference names a note address.                                                                     |
| `content.address-pack-map`                  | A pack field is an address or a map.                                                                           |
| `content.address-shortcode-case`            | An address shortcode uses lowercase letters.                                                                   |
| `content.address-type`                      | An address names an accepted type.                                                                             |
| `content.alert-attributes-braces`           | Alert attributes use braces.                                                                                   |
| `content.alert-body-empty`                  | An alert has a body.                                                                                           |
| `content.alert-marker-unclosed`             | An alert marker has closing brackets.                                                                          |
| `content.alert-type-invalid`                | An alert uses a recognized uppercase type.                                                                     |
| `content.attribute-assignment-invalid`      | Attribute assignment invalid.                                                                                  |
| `content.attribute-class-duplicate`         | Attribute class duplicate.                                                                                     |
| `content.attribute-class-invalid`           | Attribute class invalid.                                                                                       |
| `content.attribute-event-handler`           | Attribute event handler.                                                                                       |
| `content.attribute-id-duplicate`            | Attribute id duplicate.                                                                                        |
| `content.attribute-id-invalid`              | Attribute id invalid.                                                                                          |
| `content.attribute-key-duplicate`           | Attribute key duplicate.                                                                                       |
| `content.attribute-map`                     | Attribute map.                                                                                                 |
| `content.attribute-owned`                   | Attribute owned.                                                                                               |
| `content.attribute-quote-trailing`          | Attribute quote trailing.                                                                                      |
| `content.attribute-quote-unclosed`          | Attribute quote unclosed.                                                                                      |
| `content.attribute-value-quote`             | Attribute value quote.                                                                                         |
| `content.attribute-value-required`          | Attribute value required.                                                                                      |
| `content.block-attributes-braces`           | Block attributes use braces.                                                                                   |
| `content.block-empty`                       | A block has content.                                                                                           |
| `content.block-nested-secret`               | A secret does not contain another secret.                                                                      |
| `content.block-nested-unsupported`          | A block permits its nested block.                                                                              |
| `content.block-page-heading`                | A block does not contain a page-starting heading.                                                              |
| `content.block-unclosed`                    | A block has a closing fence.                                                                                   |
| `content.block-unknown`                     | A named block is recognized.                                                                                   |
| `content.caption-attributes-malformed`      | Caption attributes use closing braces.                                                                         |
| `content.caption-blank-lines`               | A caption has surrounding blank lines.                                                                         |
| `content.caption-block-unsupported`         | A captioned HTML block is supported.                                                                           |
| `content.caption-div-unclosed`              | A captioned div has a closing fence.                                                                           |
| `content.caption-fence-unsupported`         | A captioned fence is supported.                                                                                |
| `content.caption-heading-anchor-duplicate`  | A figure and heading do not share an anchor.                                                                   |
| `content.caption-id-duplicate`              | Figure identifiers are unique.                                                                                 |
| `content.caption-item-required`             | A caption has a following item.                                                                                |
| `content.caption-item-unsupported`          | The item after a caption is supported.                                                                         |
| `content.caption-text-required`             | A caption has text.                                                                                            |
| `content.caption-type-unsupported`          | A caption type is supported.                                                                                   |
| `content.cartouche-align`                   | Cartouche align.                                                                                               |
| `content.cartouche-alt-label`               | Cartouche alt label.                                                                                           |
| `content.cartouche-attribute-refused`       | Cartouche attribute refused.                                                                                   |
| `content.cartouche-class-refused`           | Cartouche class refused.                                                                                       |
| `content.cartouche-height`                  | Cartouche height.                                                                                              |
| `content.cartouche-id-refused`              | Cartouche id refused.                                                                                          |
| `content.cartouche-slug-invalid`            | Cartouche slug invalid.                                                                                        |
| `content.cartouche-slug-required`           | Cartouche slug required.                                                                                       |
| `content.culture-conflict`                  | The culture sources for a note agree.                                                                          |
| `content.dependency-index-record`           | A dependency index record uses the supported address format.                                                   |
| `content.dependency-index-unusable`         | A dependency content index is usable.                                                                          |
| `content.derived-field`                     | A note cannot declare a derived index field.                                                                   |
| `content.duplicate-address`                 | A note address identifies one note in its package.                                                             |
| `content.empty-tree`                        | A content tree contains at least one content note.                                                             |
| `content.event-anchor-duplicate`            | Event ids do not duplicate a note's prose anchors.                                                             |
| `content.fence-attributes-braces`           | Fence attributes use braces.                                                                                   |
| `content.fence-class-forbidden`             | Code fences do not declare classes.                                                                            |
| `content.fence-id-forbidden`                | Code fences do not declare an id.                                                                              |
| `content.foundry-incomplete`                | A secret block can be safely rendered in Foundry.                                                              |
| `content.frontmatter-parse`                 | A note's frontmatter can be parsed.                                                                            |
| `content.glyph-alt-label`                   | Glyph alt label.                                                                                               |
| `content.glyph-attribute-refused`           | Glyph attribute refused.                                                                                       |
| `content.glyph-class-refused`               | Glyph class refused.                                                                                           |
| `content.glyph-frame`                       | Glyph frame.                                                                                                   |
| `content.glyph-id-refused`                  | Glyph id refused.                                                                                              |
| `content.glyph-size`                        | Glyph size.                                                                                                    |
| `content.glyph-slug-invalid`                | Glyph slug invalid.                                                                                            |
| `content.glyph-slug-required`               | Glyph slug required.                                                                                           |
| `content.index-incomplete`                  | Every authored note can be included in the content index.                                                      |
| `content.markup-anchor-duplicate`           | Markup anchors are unique within a note.                                                                       |
| `content.note-body-empty`                   | A note has authored or generated content.                                                                      |
| `content.note-body-placeholder`             | A note body contains content rather than a placeholder.                                                        |
| `content.note-body-short`                   | A short note is marked as a draft when appropriate.                                                            |
| `content.note-shortcode`                    | A note shortcode uses lowercase letters and digits.                                                            |
| `content.package-type`                      | A documentation package uses note types it can publish.                                                        |
| `content.page-break-attribute`              | A page break has no key-value attributes.                                                                      |
| `content.page-break-class`                  | A page break uses only its own class.                                                                          |
| `content.page-break-id`                     | A page break has no id.                                                                                        |
| `content.page-break-marker`                 | A page break uses three hyphens.                                                                               |
| `content.page-break-placement`              | A page break stands between top-level blocks.                                                                  |
| `content.page-list-unprepared`              | A page list has a prepared result.                                                                             |
| `content.scroll-attribute-unknown`          | A scroll attribute is recognized.                                                                              |
| `content.scroll-attributes-braces`          | Scroll attributes use braces.                                                                                  |
| `content.scroll-cols`                       | A scroll column count is a positive whole number.                                                              |
| `content.scroll-empty`                      | A scroll contains text.                                                                                        |
| `content.scroll-id`                         | A scroll does not declare an ID.                                                                               |
| `content.scroll-rows`                       | A scroll row count is a positive whole number.                                                                 |
| `content.scroll-unclosed`                   | A scroll has a closing fence.                                                                                  |
| `content.secret-reference-flag`             | A secret reference sets secret to true.                                                                        |
| `content.secret-reference-key`              | A secret reference contains only declared keys.                                                                |
| `content.secret-reference-target`           | A secret reference names an address.                                                                           |
| `content.secret-reference-type`             | A private reference names a note of a type its field accepts.                                                  |
| `content.span-attributes-unclosed`          | Span attributes have closing braces.                                                                           |
| `content.span-verse-brackets`               | An inline verse has balanced brackets and attributes.                                                          |
| `content.table-incomplete`                  | A content table has a safe prepared output.                                                                    |
| `content.table-language-unsupported`        | A table uses a supported query language.                                                                       |
| `content.table-sql-fence-unclosed`          | A SQL table has a closing fence.                                                                               |
| `content.table-sql-stubs-excluded`          | A SQL table identifies excluded stubs.                                                                         |
| `content.table-sql-unprepared`              | A SQL table has a prepared result.                                                                             |
| `content.verse-attribute-refused`           | Verse attribute refused.                                                                                       |
| `content.verse-canto-anchor-duplicate`      | Verse canto anchor duplicate.                                                                                  |
| `content.verse-canto-attribute`             | Verse canto attribute.                                                                                         |
| `content.verse-canto-blank-line`            | Verse canto blank line.                                                                                        |
| `content.verse-canto-braces`                | Verse canto braces.                                                                                            |
| `content.verse-canto-class`                 | Verse canto class.                                                                                             |
| `content.verse-canto-stanza`                | Verse canto stanza.                                                                                            |
| `content.verse-canto-syntax`                | Verse canto syntax.                                                                                            |
| `content.verse-div-attributes-braces`       | Verse div attributes require braces.                                                                           |
| `content.verse-div-empty`                   | Verse div empty.                                                                                               |
| `content.verse-div-syntax`                  | Verse div syntax.                                                                                              |
| `content.verse-div-unclosed`                | Verse div unclosed.                                                                                            |
| `content.verse-inline-attribute`            | Verse inline attribute.                                                                                        |
| `content.verse-inline-blank-line`           | Verse inline blank line.                                                                                       |
| `content.verse-inline-canto`                | Verse inline canto.                                                                                            |
| `content.verse-tab`                         | Verse tab.                                                                                                     |
| `content.verse-vertical-class`              | Verse vertical class.                                                                                          |
| `content.verse-work-canto-count`            | Verse work versions require matching canto counts.                                                             |
| `content.verse-work-empty`                  | Verse work empty.                                                                                              |
| `content.verse-work-stanza-count`           | Corresponding cantos require matching stanza counts.                                                           |
| `content.verse-work-version-required`       | A verse work requires multiple versions.                                                                       |
| `coverage.affiliation-location-land`        | An affiliation location reaches a registered land.                                                             |
| `coverage.affiliation-location-required`    | An affiliation declares its location.                                                                          |
| `coverage.affiliation-location-unresolved`  | An affiliation location resolves.                                                                              |
| `coverage.archetype-artisan`                | A land has artisan coverage.                                                                                   |
| `coverage.archetype-cleric`                 | A land has cleric coverage.                                                                                    |
| `coverage.archetype-commoner`               | A land has commoner coverage.                                                                                  |
| `coverage.archetype-courtier`               | A land has courtier coverage.                                                                                  |
| `coverage.archetype-entertainer`            | A land has entertainer coverage.                                                                               |
| `coverage.archetype-guildsperson`           | A land has guildsperson coverage.                                                                              |
| `coverage.archetype-healer`                 | A land has healer coverage.                                                                                    |
| `coverage.archetype-infiltrator`            | A land has infiltrator coverage.                                                                               |
| `coverage.archetype-mage`                   | A land has mage coverage.                                                                                      |
| `coverage.archetype-mariner`                | A land has mariner coverage.                                                                                   |
| `coverage.archetype-scholar`                | A land has scholar coverage.                                                                                   |
| `coverage.archetype-skirmisher`             | A land has skirmisher coverage.                                                                                |
| `coverage.archetype-trader`                 | A land has trader coverage.                                                                                    |
| `coverage.archetype-warrior`                | A land has warrior coverage.                                                                                   |
| `coverage.archetype-woodsman`               | A land has woodsman coverage.                                                                                  |
| `coverage.cast-resolves`                    | A scenario's cast and locations resolve.                                                                       |
| `coverage.district-parent`                  | A district has a valid parent.                                                                                 |
| `coverage.homed-being`                      | A settlement has a homed being.                                                                                |
| `coverage.reciprocal-links`                 | Related places link reciprocally.                                                                              |
| `coverage.shared-governance`                | A distinct polity has distinct governance.                                                                     |
| `coverage.unique-linked`                    | A unique item is linked to a person or place.                                                                  |
| `coverage.unpointed-child`                  | A child note is linked from its parent.                                                                        |
| `culture.affiliation-reach`                 | An affiliation reaches a culture, its own or one inherited from its parents.                                   |
| `culture.choice-names-another-note`         | A culture note's culture names the note itself.                                                                |
| `culture.choice-not-culture`                | A note's culture names a lore note of the culture subtype.                                                     |
| `culture.choice-setting-guide-missing`      | A setting guide states the culture it introduces.                                                              |
| `culture.choice-setting-guide-only`         | Only a setting guide states a culture on a doc note.                                                           |
| `culture.household-size-positive`           | A culture's household size is a positive number.                                                               |
| `culture.household-size-scope`              | Only a culture note states a household size.                                                                   |
| `culture.language-unresolved`               | A culture resolves to a language through itself or its parent cultures.                                        |
| `culture.parents-cycle`                     | A culture is never its own ancestor.                                                                           |
| `culture.parents-field-conflict`            | Parent cultures at the same depth agree on each field the culture inherits.                                    |
| `culture.parents-note-type`                 | Only a culture lore note states parents.                                                                       |
| `culture.parents-target-subtype`            | Each parent of a culture is itself a culture.                                                                  |
| `culture.parents-target-type`               | Each parent of a culture is a lore note.                                                                       |
| `culture.parents-unresolved`                | Each parent of a culture resolves in the package or its dependencies.                                          |
| `data-key.allowed`                          | A nested data value belongs to its declared vocabulary.                                                        |
| `data-key.required`                         | A nested data map contains its required keys.                                                                  |
| `data-key.shape`                            | A nested data value has its declared shape.                                                                    |
| `data-key.unknown`                          | A nested data map contains only declared keys.                                                                 |
| `date.ambiguous-numeric-day`                | A numeric date cannot lose an authored trailing zero.                                                          |
| `date.approximate-day`                      | An approximate date uses month or year precision.                                                              |
| `date.canonical-day-range`                  | A canonical day is inside the world year.                                                                      |
| `date.canonical-offset-invalid`             | A canonical offset uses whole days and a valid year length.                                                    |
| `date.canonical-offset-range`               | A canonical day offset fits the supported integer range.                                                       |
| `date.canonical-parts-invalid`              | A canonical date has a whole year and an in-range day.                                                         |
| `date.canonical-range`                      | A resolved date fits the supported day range.                                                                  |
| `date.canonical-required`                   | A calendar conversion receives a canonical day.                                                                |
| `date.canonical-syntax`                     | A canonical date uses a valid year and day.                                                                    |
| `date.canonical-time-range`                 | A canonical time identifies a second inside one day.                                                           |
| `date.canonical-year-range`                 | A canonical year fits the supported integer range.                                                             |
| `date.day-range`                            | A date day is within its month.                                                                                |
| `date.day-without-month`                    | A date with a day also identifies a month.                                                                     |
| `date.era-ambiguous`                        | A date era identifies one calendar era.                                                                        |
| `date.era-conversion-invalid`               | Era conversion uses whole canonical and epoch years.                                                           |
| `date.era-ended`                            | A named date falls before its era ends.                                                                        |
| `date.era-months-required`                  | A named date uses a calendar with declared months.                                                             |
| `date.era-qualifier-invalid`                | An era qualifier follows the calendar and era address format.                                                  |
| `date.era-qualifier-required`               | A named reckoning identifies its calendar and era.                                                             |
| `date.era-unknown`                          | A date names a declared calendar era.                                                                          |
| `date.era-year-positive`                    | A named era date has a positive year.                                                                          |
| `date.frontmatter-syntax`                   | A frontmatter date uses an admitted form.                                                                      |
| `date.month-range`                          | A date month is within its calendar.                                                                           |
| `date.named-required`                       | A named conversion includes a calendar date.                                                                   |
| `date.number-range`                         | Date components fit the supported integer range.                                                               |
| `date.syntax`                               | A date uses an admitted form.                                                                                  |
| `date.time-range`                           | A date time uses valid 24-hour values.                                                                         |
| `date.unknown-disallowed`                   | Unknown dates occur only in fields that admit them.                                                            |
| `date.world-year-required`                  | A named date has a declared world year length.                                                                 |
| `date.year-zero`                            | A dated event does not use year zero unless its field admits it.                                               |
| `event.address-invalid`                     | An event field that names a note holds an Address.                                                             |
| `event.cause-misplaced`                     | An event states a cause only beside a misattributed knowledge value.                                           |
| `event.follows-cycle`                       | An event never follows from itself through a chain of follows.                                                 |
| `event.follows-later`                       | An event follows only an earlier event.                                                                        |
| `event.id-duplicate`                        | An event id is unique within its note.                                                                         |
| `event.id-form`                             | An event id is an address segment of lowercase letters and digits.                                             |
| `event.id-missing`                          | Each event of a note that holds two or more events has an id.                                                  |
| `event.recurs-both`                         | A recurrence declares either an interval or an enumeration, not both.                                          |
| `event.recurs-every-invalid`                | A recurrence interval is a whole number of years, 1 or more.                                                   |
| `event.recurs-neither`                      | A recurrence declares an interval or an enumeration.                                                           |
| `event.recurs-on-list`                      | A recurrence enumeration is a list of dates.                                                                   |
| `event.recurs-on-order`                     | Each date of a recurrence enumeration is a later occurrence than the event's own date.                         |
| `event.recurs-until-with-on`                | A recurrence enumeration does not also state an end.                                                           |
| `event.recurs-when-missing`                 | A recurring event states the date its recurrence counts from.                                                  |
| `event.recurs-year-zero`                    | A recurrence beside a date of year 0 states no interval above 1, because no anchor year counts it.             |
| `event.reference-unresolved`                | An event's reference to another event or note resolves.                                                        |
| `event.string-blank`                        | An event field that is text states a value.                                                                    |
| `event.value-not-admitted`                  | An event field holds one of the values it admits.                                                              |
| `expression.comparison-operands`            | A comparison uses finite numeric operands.                                                                     |
| `expression.date-arguments`                 | Date formatting receives valid arguments.                                                                      |
| `expression.date-calendar`                  | The selected calendar prints the date.                                                                         |
| `expression.date-invalid`                   | A formatted date resolves.                                                                                     |
| `expression.digits-number`                  | Digits receives a finite number.                                                                               |
| `expression.event-absent`                   | An event reference names a note with an event.                                                                 |
| `expression.event-address`                  | An event reference names an address.                                                                           |
| `expression.event-ambiguous`                | An event reference selects one event.                                                                          |
| `expression.event-anchor-kind`              | An event reference names an event anchor.                                                                      |
| `expression.event-anchor-missing`           | An event reference names an existing anchor.                                                                   |
| `expression.event-field`                    | An event reference uses an accepted field.                                                                     |
| `expression.event-field-missing`            | The referenced event states the requested field.                                                               |
| `expression.event-own-note`                 | An event reference resolves its own note.                                                                      |
| `expression.event-resolution`               | An event reference has an event resolver.                                                                      |
| `expression.event-target-note`              | An event reference names a resolved note.                                                                      |
| `expression.ref-address`                    | A figure reference names an address.                                                                           |
| `expression.ref-caption`                    | A caption form names a captioned figure.                                                                       |
| `expression.ref-field-quoted`               | An event reference field is quoted.                                                                            |
| `expression.ref-form`                       | A figure reference uses an accepted form.                                                                      |
| `expression.ref-form-and-field`             | A reference selects a figure form or an event field.                                                           |
| `expression.ref-form-quoted`                | A figure reference form is quoted.                                                                             |
| `expression.ref-own-figure`                 | A reference names a figure on its note.                                                                        |
| `expression.ref-target-figure`              | A reference names a figure on its target note.                                                                 |
| `expression.ref-target-note`                | A figure reference names a resolved note.                                                                      |
| `expression.ref-unnumbered`                 | An unnumbered figure uses a caption form.                                                                      |
| `expression.sql-query`                      | An SQL helper names a nonempty query.                                                                          |
| `expression.sql-query-failed`               | An SQL expression query executes successfully.                                                                 |
| `expression.sql-result-empty`               | An SQL expression returns a nonempty scalar.                                                                   |
| `expression.sql-result-shape`               | An SQL expression returns one row and one column.                                                              |
| `expression.sql-result-type`                | An SQL expression returns a supported scalar type.                                                             |
| `expression.sql-unprepared`                 | An SQL helper has a prepared result.                                                                           |
| `expression.syntax`                         | An expression uses valid syntax.                                                                               |
| `expression.words-integer`                  | Words receives a whole number.                                                                                 |
| `expression.words-range`                    | Words receives a supported number.                                                                             |
| `frontmatter.address-unresolved`            | A data reference resolves to a note in this package or a dependency.                                           |
| `frontmatter.archetype-commoner`            | The commoner archetype stands alone.                                                                           |
| `frontmatter.archetype-unknown`             | An archetype belongs to the reference vocabulary.                                                              |
| `frontmatter.archetypes-required`           | A character or NPC declares an archetype.                                                                      |
| `frontmatter.art-empty`                     | An artwork field names an image or is omitted.                                                                 |
| `frontmatter.art-inert`                     | An artwork field reaches the note's emitted document.                                                          |
| `frontmatter.being-height-invalid`          | A being height uses supported metric or imperial units.                                                        |
| `frontmatter.being-weight-invalid`          | A being weight uses supported metric or imperial units.                                                        |
| `frontmatter.command-anchor`                | A command anchor names a heading.                                                                              |
| `frontmatter.command-anchor-missing`        | A documented anchor names a heading on its page.                                                               |
| `frontmatter.command-file`                  | A command file is a repository-relative path without dot segments.                                             |
| `frontmatter.command-file-missing`          | A documented program names an existing regular file.                                                           |
| `frontmatter.command-mapping`               | A command declaration is a mapping.                                                                            |
| `frontmatter.command-name`                  | A command has a nonempty single-line invocation.                                                               |
| `frontmatter.command-script`                | A command script names an npm script.                                                                          |
| `frontmatter.command-script-missing`        | A documented script exists in package.json.                                                                    |
| `frontmatter.command-source`                | A command states exactly one script or file.                                                                   |
| `frontmatter.command-unknown-key`           | A command declaration uses declared keys.                                                                      |
| `frontmatter.commands-list`                 | Commands metadata is a list.                                                                                   |
| `frontmatter.crafting-skill-ambiguous`      | A crafting skill shortcode identifies one skill.                                                               |
| `frontmatter.data-field-shape`              | A data field has its declared shape.                                                                           |
| `frontmatter.data-key`                      | The data block contains fields declared for the note type.                                                     |
| `frontmatter.data-map`                      | The data block is a map.                                                                                       |
| `frontmatter.data-misplaced`                | A data field is written in the data block.                                                                     |
| `frontmatter.documentation-yaml-syntax`     | Documentation frontmatter uses valid YAML syntax.                                                              |
| `frontmatter.embedded-shortcode-duplicate`  | Embedded items have unique type and shortcode pairs.                                                           |
| `frontmatter.english-name-empty`            | Each declared English name form states a value.                                                                |
| `frontmatter.english-name-form`             | Each English name form is written in English letters and spacing.                                              |
| `frontmatter.english-name-missing`          | A declared English name is a map of its forms.                                                                 |
| `frontmatter.english-name-subtype`          | Only a culture or folk lore note, or a polity affiliation, declares an English name.                           |
| `frontmatter.entry-string`                  | A text entry has a string shape.                                                                               |
| `frontmatter.field-invalid`                 | A field's value passes the check its declaration carries.                                                      |
| `frontmatter.field-required`                | A required field is present.                                                                                   |
| `frontmatter.field-shape`                   | A field has its declared shape.                                                                                |
| `frontmatter.field-shortcode`               | An embedded reference uses a shortcode.                                                                        |
| `frontmatter.field-shortcode-unresolved`    | An embedded reference names a known shortcode.                                                                 |
| `frontmatter.gm-secret-markup`              | A GM note does not contain secret markup.                                                                      |
| `frontmatter.lang-unknown`                  | A note's language is a code the package declares.                                                              |
| `frontmatter.map-entry-shape`               | A map entry has its declared value shape.                                                                      |
| `frontmatter.name-character-part`           | A character name part is a nonempty string.                                                                    |
| `frontmatter.name-duplicate-full`           | English forms do not repeat the full name.                                                                     |
| `frontmatter.name-full`                     | A name has a nonempty full form.                                                                               |
| `frontmatter.name-key`                      | A name contains only declared keys and language codes.                                                         |
| `frontmatter.name-language-forms`           | Language forms are lists of nonempty strings.                                                                  |
| `frontmatter.name-map`                      | A name is a map.                                                                                               |
| `frontmatter.name-sort`                     | A sort name is a nonempty string.                                                                              |
| `frontmatter.pack-key`                      | A keyed map names a declared pack or its default.                                                              |
| `frontmatter.package-forbidden`             | A note does not declare its package.                                                                           |
| `frontmatter.parents-cycle`                 | A note is never its own ancestor through its parents.                                                          |
| `frontmatter.population-map`                | A population field is a map that states an actual figure.                                                      |
| `frontmatter.reference-shortcode`           | A reference shortcode uses the accepted format.                                                                |
| `frontmatter.social-tie-address-invalid`    | A social tie target has a complete address.                                                                    |
| `frontmatter.social-tie-duplicate-target`   | A being names each social tie target once.                                                                     |
| `frontmatter.social-tie-secret-membership`  | A public social tie does not reveal secret membership.                                                         |
| `frontmatter.social-tie-self`               | A social tie names another being or affiliation.                                                               |
| `frontmatter.social-tie-target-type`        | A social tie names a being or affiliation.                                                                     |
| `frontmatter.social-tie-target-unresolved`  | A social tie target resolves.                                                                                  |
| `frontmatter.social-tie-term-invalid`       | A social tie uses a declared relationship term.                                                                |
| `frontmatter.social-ties-map`               | A being’s social ties are a map.                                                                               |
| `frontmatter.subtype-charset`               | A subtype uses the address character set.                                                                      |
| `frontmatter.subtype-forbidden`             | A note declares a subtype only when its type accepts one.                                                      |
| `frontmatter.subtype-unknown`               | A subtype belongs to the type's declared vocabulary.                                                           |
| `frontmatter.system-block-discarded`        | A system block belongs to a pack that compiles that system's documents.                                        |
| `frontmatter.system-item-key-duplicate`     | System item keys are distinct within their list.                                                               |
| `frontmatter.system-key`                    | A system block contains fields declared for the note type.                                                     |
| `frontmatter.tag-near-miss`                 | A classifying tag is spelled as declared.                                                                      |
| `frontmatter.texinfo-after`                 | Texinfo after lists page addresses.                                                                            |
| `frontmatter.texinfo-before`                | Texinfo before lists page addresses.                                                                           |
| `frontmatter.texinfo-mapping`               | Texinfo metadata is a mapping.                                                                                 |
| `frontmatter.texinfo-parent`                | Texinfo parent names a page or is null.                                                                        |
| `frontmatter.texinfo-unknown-key`           | Texinfo metadata uses declared keys.                                                                           |
| `frontmatter.top-level-key`                 | A note uses declared top-level keys.                                                                           |
| `frontmatter.type-charset`                  | A note type uses the address character set.                                                                    |
| `frontmatter.type-partially-compiled`       | A pack is declared for every document class a note type compiles into.                                         |
| `frontmatter.type-schema`                   | A note type has a declared schema.                                                                             |
| `frontmatter.type-unclaimed`                | A note type is compiled by at least one declared pack.                                                         |
| `glossary.definition-redundant`             | A glossary definition adds to the sense it replaces.                                                           |
| `glossary.duplicate-name`                   | A glossary states each term once.                                                                              |
| `glossary.language-address`                 | A glossary language uses an address.                                                                           |
| `glossary.language-missing`                 | A glossary term resolves to a language.                                                                        |
| `glossary.language-type`                    | A glossary language names a language skill.                                                                    |
| `glossary.language-unresolved`              | A glossary language resolves to a note.                                                                        |
| `glossary.owner-type`                       | A glossary belongs to a culture or affiliation.                                                                |
| `glossary.pronunciation`                    | A pronunciation is a readable respelling.                                                                      |
| `glossary.term-missing`                     | An undefined glossary term names an existing term.                                                             |
| `homepage.duplicate`                        | A content tree has only one homepage.                                                                          |
| `homepage.id-forbidden`                     | A homepage has no compendium document ID.                                                                      |
| `homepage.landing-forbidden`                | A homepage has no landing card block.                                                                          |
| `homepage.required`                         | A content tree contains a homepage.                                                                            |
| `homepage.shortcode-required`               | A homepage declares a shortcode.                                                                               |
| `item.chance-range`                         | An item's chance is a percentage from 0 to 100.                                                                |
| `item.culture-items-subtype`                | Only a culture lore note lists the items its people carry.                                                     |
| `item.inline-kind-missing`                  | An item defined inline states its kind.                                                                        |
| `item.inline-name-missing`                  | An item defined inline states its name.                                                                        |
| `item.key-duplicate`                        | Each entry of a note's item list has its own key.                                                              |
| `item.kind-missing`                         | An item note states what sort of item it is.                                                                   |
| `item.model-address-invalid`                | An item entry's model is an accepted Address.                                                                  |
| `item.model-document`                       | An item entry's model names the item note and not one system's document.                                       |
| `item.model-module-missing`                 | An item entry's model names a package the note's package requires.                                             |
| `item.model-not-item-note`                  | An item entry's model names a note of an item type.                                                            |
| `item.model-system-owned`                   | An item entry's model names a note of a setting and never of a game system.                                    |
| `item.model-unresolved`                     | An item entry's model resolves to a note.                                                                      |
| `item.unique-link`                          | A unique item links the place or being where it lies or who holds it.                                          |
| `link.ambiguous`                            | A link identifies one published target.                                                                        |
| `link.embed-documentation-package`          | A Foundry embed does not name documentation-only assets.                                                       |
| `link.embed-missing-relationship`           | A Foundry embed names a declared package relationship.                                                         |
| `link.embed-not-asset`                      | An embed names a file asset.                                                                                   |
| `link.embed-packagebuild`                   | A Foundry embed does not depend on package-build assets.                                                       |
| `link.event-anchor`                         | A prose link does not name an event.                                                                           |
| `link.frontmatter-wikilink`                 | Frontmatter contains data rather than wikilinks.                                                               |
| `link.homepage-landing-url`                 | A homepage uses the host-free landing address.                                                                 |
| `link.homepage-package-url`                 | A homepage uses relocatable package addresses.                                                                 |
| `link.homepage-wikilink`                    | A homepage uses Markdown links.                                                                                |
| `link.invalid-address`                      | A link target uses the address grammar.                                                                        |
| `link.no-content-index`                     | A linked package publishes a content index.                                                                    |
| `link.pathname-empty`                       | A pathname names a file.                                                                                       |
| `link.pathname-foundry-root`                | A pathname uses a package address rather than a Foundry installation path.                                     |
| `link.ref-attribute`                        | A wikilink does not declare a ref attribute.                                                                   |
| `link.segment-case`                         | Address segments use lowercase.                                                                                |
| `link.shortcode-case`                       | A link shortcode uses lowercase.                                                                               |
| `link.stub`                                 | A link target has a published body.                                                                            |
| `link.system-unresolved`                    | An address in a system field resolves to a declared note.                                                      |
| `link.unknown-anchor`                       | A link names a published section.                                                                              |
| `link.unknown-type`                         | A link names a known content type.                                                                             |
| `link.unlabelled`                           | A wikilink carries a label.                                                                                    |
| `link.unresolved`                           | A link target resolves to a published note.                                                                    |
| `names.kind-invalid`                        | A name span declares a kind that its vocabulary admits.                                                        |
| `names.unwritten-or-conflicting`            | Each name used in prose is written in a note, and every use agrees on its kind.                                |
| `note.frontmatter-missing`                  | A note opens with a frontmatter block.                                                                         |
| `note.page-missing`                         | A note has a type and publishes a page.                                                                        |
| `note.unparseable`                          | A note's frontmatter parses.                                                                                   |
| `outline.forbidden-slot`                    | A note omits slots forbidden for its kind.                                                                     |
| `outline.misplaced-level`                   | An outline anchor uses its required level.                                                                     |
| `outline.missing-required`                  | A note has its required outline anchor.                                                                        |
| `outline.out-of-order`                      | Outline slots occur in their required order.                                                                   |
| `outline.scenario-backlink`                 | A scenario location links back to the scenario.                                                                |
| `outline.see-also-not-last`                 | See Also is the final section.                                                                                 |
| `page-list.allow-empty-boolean`             | Page-list allow-empty uses a Boolean.                                                                          |
| `page-list.attribute-unknown`               | Page-list attributes are recognized.                                                                           |
| `page-list.body-forbidden`                  | A page-list fence has no body.                                                                                 |
| `page-list.descriptions-boolean`            | Page-list descriptions use a Boolean.                                                                          |
| `page-list.empty`                           | A page list selects at least one page unless allowed empty.                                                    |
| `page-list.fence-unclosed`                  | A page list has a closing fence.                                                                               |
| `page-list.sort-invalid`                    | A page-list sort order is recognized.                                                                          |
| `page-list.tag-required`                    | A page list declares a tag.                                                                                    |
| `page-list.type-invalid`                    | A page-list type names a note type.                                                                            |
| `place.district-parent-kind`                | A district's parent is a settlement or a region.                                                               |
| `place.district-parent-missing`             | A district names the settlement or region it stands within.                                                    |
| `place.government-missing`                  | A populated place states its government, or null for complete anarchy.                                         |
| `place.market-class`                        | A place's market is one of the declared market classes.                                                        |
| `place.purpose-selected`                    | A place's purpose selects one of the tags the place carries.                                                   |
| `place.purpose-subtype`                     | Only a settlement, site or structure states a purpose.                                                         |
| `place.purpose-tag`                         | A place's purpose is a place character tag.                                                                    |
| `place.range-with-seat`                     | A body states a range only when it has no seat.                                                                |
| `place.relation-bearing-invalid`            | A border or route states a bearing from the declared set.                                                      |
| `place.relation-border-bearing-mismatch`    | The two ends of a border state opposite bearings.                                                              |
| `place.relation-border-reciprocal-missing`  | A border is stated at both of the places it joins.                                                             |
| `place.relation-child-border`               | A place does not border its own child.                                                                         |
| `place.relation-days-invalid`               | A route states its days as one of the declared travel markers.                                                 |
| `place.relation-duplicate`                  | A pair of places appears once in a place's borders or once per route mode.                                     |
| `place.relation-leagues-invalid`            | A route states its length as a distance in leagues.                                                            |
| `place.relation-mode-invalid`               | A route states a mode of travel from the declared set.                                                         |
| `place.relation-parent-border`              | A place does not border its own parent.                                                                        |
| `place.relation-route-bearing-mismatch`     | The two ends of a route state opposite bearings.                                                               |
| `place.relation-route-days-mismatch`        | The two ends of a route state the same number of days.                                                         |
| `place.relation-route-mode-mismatch`        | The two ends of a route state the same mode of travel.                                                         |
| `place.relation-route-reciprocal-missing`   | A route is stated at both of the places it joins.                                                              |
| `place.relation-target-form`                | A border or route names a place by shortcode or address.                                                       |
| `place.relation-target-kind`                | A border or route names a place note.                                                                          |
| `place.relation-target-not-place`           | A border or route links two places and not another kind of note.                                               |
| `place.relation-target-unindexed`           | A border or route names a place in a package whose content is indexed.                                         |
| `place.relation-target-unresolved`          | A border or route names a place that the package or a fetched index declares.                                  |
| `place.relation-terrain-mode`               | A route crosses only terrain that its mode of travel can cross.                                                |
| `place.relation-terrain-unknown`            | A route crosses terrain from the declared registry.                                                            |
| `place.route-journeys-missing`              | A route states at least one journey.                                                                           |
| `population.disputed-figure`                | A cited population figure matches the figure on the place's own note.                                          |
| `population.over-full-region`               | The regions inside a place count no more people than the place states.                                         |
| `population.oversized-settlement`           | A settlement holds no more people than any place containing it states.                                         |
| `population.secret-journal-destination`     | Secret relationships and population facts have one journal destination.                                        |
| `population.secret-relation-unresolved`     | A secret relationship names a target that resolves.                                                            |
| `portrait.items-unresolved`                 | The items a portrait draws on resolve, so its freshness can be checked.                                        |
| `portrait.prompt-blank`                     | A portrait prompt holds the portrait's exact prompt text.                                                      |
| `portrait.prompt-required`                  | A note with a portrait block states the portrait prompt.                                                       |
| `portrait.prompt-stale`                     | A portrait prompt matches the prompt its declared data generates.                                              |
| `portrait.settings-direction`               | A portrait direction names only what the portrait vocabulary allows.                                           |
| `portrait.settings-field`                   | Portrait settings state a nonblank model, seed and age band.                                                   |
| `portrait.settings-incomplete`              | Portrait settings carry the model, seed and age band that freshness needs.                                     |
| `portrait.settings-invalid`                 | Portrait settings produce a prompt.                                                                            |
| `settlement.body-table`                     | Settlement facts are declared in frontmatter.                                                                  |
| `settlement.complete-population`            | Settlements account for the territorial population in complete mode.                                           |
| `settlement.declaration-shape`              | Only a polity declares a settlement list.                                                                      |
| `settlement.duplicate-entry`                | A settlement has one source within its territory.                                                              |
| `settlement.economic-focus`                 | Economic focus is nonempty text.                                                                               |
| `settlement.fortification`                  | The settlement fortification has an accepted value.                                                            |
| `settlement.generator-burg-slot`            | A burg generator source has no slot.                                                                           |
| `settlement.generator-source-extra-key`     | A generator source has only declared keys.                                                                     |
| `settlement.generator-source-id`            | A generator source object ID is a nonnegative integer.                                                         |
| `settlement.generator-source-kind`          | A generator source has an accepted kind.                                                                       |
| `settlement.generator-source-map`           | Generator source is a map identity.                                                                            |
| `settlement.generator-source-map-id`        | A generator source has a valid map ID.                                                                         |
| `settlement.generator-source-slot`          | A generator source slot is a nonnegative integer.                                                              |
| `settlement.heading`                        | A note has at most one Settlements heading with its standard anchor.                                           |
| `settlement.households`                     | Households is a nonnegative whole number or null.                                                              |
| `settlement.market`                         | The settlement market has an accepted value.                                                                   |
| `settlement.notes`                          | Settlement notes are nonempty text.                                                                            |
| `settlement.polity-cycle`                   | A polity's chain of superiors is acyclic.                                                                      |
| `settlement.polity-superior`                | A polity declares at most one superior.                                                                        |
| `settlement.population-actual`              | Actual settlement population is null, zero or a positive rounded whole number.                                 |
| `settlement.population-apparent`            | Apparent settlement population is null, zero or a positive rounded whole number.                               |
| `settlement.population-extra-key`           | A settlement population has only declared keys.                                                                |
| `settlement.population-required`            | A listed settlement declares population, including null when unknown.                                          |
| `settlement.population-shape`               | A settlement population is a map with an actual figure.                                                        |
| `settlement.reference-government`           | A populated settlement names an existing polity or lineage as its government.                                  |
| `settlement.reference-holder`               | A listed settlement holder resolves to a being or affiliation, or is written as a name.                        |
| `settlement.reference-location`             | A listed settlement location resolves to an existing place.                                                    |
| `settlement.reference-parents`              | Each polity parent resolves to an existing polity.                                                             |
| `settlement.reference-polity`               | A listed settlement polity resolves to a polity or is written as a name.                                       |
| `settlement.row-keys`                       | A settlement entry contains only declared fields.                                                              |
| `settlement.row-shape`                      | Each settlement list entry is a mapping.                                                                       |
| `settlement.settlement`                     | A listed settlement has a nonempty name.                                                                       |
| `settlement.settlement-name`                | Listed settlements use names without explicit note addresses.                                                  |
| `settlement.stronghold`                     | The settlement stronghold has an accepted value.                                                               |
| `settlement.territorial-actual`             | Actual territorial population is null, zero or a positive rounded whole number.                                |
| `settlement.territorial-apparent`           | Apparent territorial population is null, zero or a positive rounded whole number.                              |
| `settlement.territorial-ceiling`            | Settlement population does not exceed territorial population.                                                  |
| `settlement.territorial-extra-key`          | Territorial population has only declared keys.                                                                 |
| `settlement.territorial-required`           | A polity with settlements, a seat, or subordinate polities declares territorial population.                    |
| `settlement.territorial-shape`              | Territorial population is a map with an actual figure.                                                         |
| `settlement.type`                           | The settlement type has an accepted value.                                                                     |
| `settlement.urban-share`                    | Urban settlement population stays within the configured share.                                                 |
| `table.sql-allow-empty-boolean`             | SQL allow-empty uses a Boolean.                                                                                |
| `table.sql-attribute-unknown`               | SQL fence attributes are recognized.                                                                           |
| `table.sql-cell-object`                     | An SQL table cell does not contain an object.                                                                  |
| `table.sql-cell-object-list`                | An SQL table cell does not contain a list of objects.                                                          |
| `table.sql-empty`                           | An SQL table selects at least one row unless allowed empty.                                                    |
| `table.sql-file-reference`                  | SQL queries select notes without file references.                                                              |
| `table.sql-key-invalid`                     | SQL key uses an accepted value.                                                                                |
| `table.sql-key-table-layout`                | SQL key applies to a dictionary or glossary.                                                                   |
| `table.sql-layout-column-required`          | An SQL layout selects its required columns.                                                                    |
| `table.sql-layout-invalid`                  | SQL layout is recognized.                                                                                      |
| `table.sql-reference-context`               | An SQL reference has a complete Address context.                                                               |
| `table.sql-reference-invalid`               | An SQL reference is an Address.                                                                                |
| `table.sql-render-column-required`          | An SQL table selects a rendered column.                                                                        |
| `table.sql-section-level-invalid`           | SQL section level is from one through six.                                                                     |
