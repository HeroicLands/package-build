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

| Rule                                     | Meaning                                                          |
| ---------------------------------------- | ---------------------------------------------------------------- |
| `art.address-malformed`                  | An image address has the complete canonical shape.               |
| `art.address-missing`                    | An image declares its address.                                   |
| `art.alternative-not-human`              | The named alternative is explicitly non-AI.                      |
| `art.alternative-required`               | An AI-generated master names a non-AI alternative.               |
| `art.alternative-self-reference`         | A master cannot name itself as its non-AI alternative.           |
| `art.composition-component-duplicate`    | A composition component has a unique address.                    |
| `art.composition-component-missing`      | A composition names an existing component.                       |
| `art.composition-component-nested`       | A composition component is a source without its own recipe.      |
| `art.composition-self-reference`         | A composition cannot use itself as a component.                  |
| `art.dependency-master-mismatch`         | A dependency master's metadata matches its pinned artwork index. |
| `art.dependency-master-unindexed`        | A dependency master appears in its pinned artwork index.         |
| `art.derivative-alternative-forbidden`   | A derivative does not repeat its master alternative.             |
| `art.derivative-composition-private`     | A derivative does not disclose the private composition.          |
| `art.derivative-field-absent-on-master`  | Repeated derivative metadata is carried by its master.           |
| `art.derivative-field-mismatch`          | Repeated derivative metadata agrees with its master.             |
| `art.derivative-from-mismatch`           | A derivative names its master address.                           |
| `art.derivative-marker-invalid`          | A derivative marker has the required true value.                 |
| `art.derivative-marker-missing`          | A WebP or JPEG is marked as a derivative.                        |
| `art.derivative-master-missing`          | A derivative has a master among the checked files.               |
| `art.derivative-note-missing`            | Derivative note fields identify an indexed note.                 |
| `art.derivative-note-name-mismatch`      | A derivative name agrees with its indexed note.                  |
| `art.derivative-note-private`            | Derivative note fields identify a public note.                   |
| `art.derivative-note-selection-mismatch` | A derivative primary note agrees with the note naming the image. |
| `art.identifier-address-mismatch`        | An image identifier agrees with its address.                     |
| `art.jpeg-derived-from`                  | A JPEG names its master address.                                 |
| `art.jpeg-foreign-metadata`              | A JPEG carries no foreign metadata.                              |
| `art.jpeg-metadata-forbidden`            | A JPEG carries only the allowed metadata fields.                 |
| `art.master-address-duplicate`           | Each original master has a unique address.                       |
| `art.png-derived-marker`                 | A PNG master is not marked as a derivative.                      |
| `art.primary-note-malformed`             | The primary note address has the complete canonical shape.       |
| `art.primary-note-missing`               | The primary note exists in the content index.                    |
| `art.primary-note-name-mismatch`         | The artwork name agrees with the named primary note.             |
| `art.primary-note-selection-mismatch`    | The primary note agrees with the note naming the picture.        |
| `art.referenced-master-missing`          | A referenced indexed picture has its original available.         |
| `art.slot-size`                          | A picture fits the dimensions required by its slot.              |
| `art.standard-text-mismatch`             | XMP and standard text agree.                                     |
| `art.standard-text-missing`              | A PNG carries standard text for its XMP metadata.                |
| `art.subject-invalid`                    | An original declares a subject from the supported list.          |
| `art.subject-other-description`          | An original with subject other describes its subject.            |
| `art.subject-xmp-duplicate`              | The XMP packet declares a single subject.                        |
| `art.subject-xmp-malformed`              | The subject declaration is valid XMP.                            |
| `art.xmp-field-missing`                  | XMP contains the field declared in standard text.                |
| `art.xmp-packet-missing`                 | An image contains its required XMP metadata.                     |
| `content.address-anchor`                 | An address field accepts only its declared anchor shape.         |
| `content.address-entry-list`             | An address-containing entries field is a list.                   |
| `content.address-invalid`                | An address uses an accepted format.                              |
| `content.address-list`                   | A list field contains addresses.                                 |
| `content.address-map`                    | An address-keyed field is a map.                                 |
| `content.address-note-system`            | A language reference names a note address.                       |
| `content.address-pack-map`               | A pack field is an address or a map.                             |
| `content.address-shortcode-case`         | An address shortcode uses lowercase letters.                     |
| `content.address-type`                   | An address names an accepted type.                               |
| `content.culture-conflict`               | The culture sources for a note agree.                            |
| `content.dependency-index-record`        | A dependency index record uses the supported address format.     |
| `content.dependency-index-unusable`      | A dependency content index is usable.                            |
| `content.derived-field`                  | A note cannot declare a derived index field.                     |
| `content.duplicate-address`              | A note address identifies one note in its package.               |
| `content.empty-tree`                     | A content tree contains at least one content note.               |
| `content.frontmatter-parse`              | A note's frontmatter can be parsed.                              |
| `content.note-shortcode`                 | A note shortcode uses lowercase letters and digits.              |
| `content.package-type`                   | A documentation package uses note types it can publish.          |
| `content.secret-reference-flag`          | A secret reference sets secret to true.                          |
| `content.secret-reference-key`           | A secret reference contains only declared keys.                  |
| `content.secret-reference-target`        | A secret reference names an address.                             |
