---
"@heroiclands/package-build": patch
---

**Content and notes**

- A polity's `data.seat` may now be the shortcode of a row in its own `data.settlements` list as well as a place note, and the row is read first.
- A seat that names neither a row nor a note is still reported, and only a non-null `tributeTo` on the seat row triggers `settlement.seat-tribute`.
- A seat row's population counts once in the polity's total, and a town, city or metropolis seat counts toward the urban share.
- The content index adds `seatRow` to a polity whose seat is a row, readable from `sql` fences, and public output omits it for a secret seat.
- A seat row's location places the polity in the generated currency tables.
