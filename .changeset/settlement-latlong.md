---
"@heroiclands/package-build": patch
---

**Content and notes**

- A place note may state `data.location.lat` and `data.location.long`, each a number or null with at most five decimals (`place.location-coordinate`). Latitude runs from -90 to 90 and longitude from above -180 to 180.
- A polity's `data.settlements` rows may state `lat`, `long`, `shortcode` and `tributeTo`. Once any row of a list states one of these keys, every row of that list must state all four (`settlement.row-location-keys`); lists that state none stay valid.
- A row's `shortcode` is lowercase letters and digits and is unique across all rows and all note shortcodes (`settlement.row-shortcode`, `settlement.row-shortcode-duplicate`).
- A row's `tributeTo` is null, the shortcode of another row in the same list, or the shortcode of a settlement note; a row that pays itself or sits in a loop is an error (`settlement.tribute-to`, `settlement.tribute-cycle`).
- A row's `lat` and `long` follow the same range and decimals rule as a place's (`settlement.row-coordinate`).
