---
"@heroiclands/package-build": patch
---

**Languages and scripts**

- A language note's `data.register` row takes four more kinds: `body`, `deity`, `people` and `work`, beside `byname`, `given` and `place`.
- `body` names an order, polity or lineage; `deity` a deity or spirit; `people` a people, tongue or script; `work` a book, song or code.
- A register row of any other kind is refused at its value, and the message names the seven kinds.
- An element's `kind` and a naming draw's kinds take only `byname`, `given` and `place`, and refuse the four register-only kinds.
