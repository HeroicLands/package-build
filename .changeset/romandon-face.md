---
"@heroiclands/package-build": patch
---

**Rendering and sites**

- Names and tongue words in body text are set in Andika on the site, in Foundry journals and in books once `@heroiclands/fonts` is installed.
- The face matches the text's letter height by its size factor and never raises its line; bold and italic keep their weight and slant.
- The site and Foundry module ship the face's files and licence only when notes have Rómandon text; books find it in the fonts package.
- A `romandon.face` other than Andika is refused, with a finding, unless the installed fonts package registers it as a text face.
