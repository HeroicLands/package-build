---
"@heroiclands/package-build": patch
---

**Content and notes**

- A `doc` can be a racial guide, `subType: racialguide`, which introduces one people rather than a setting. It names the people's culture in `data.culture`, and it renders as the same kind of journal page as a setting guide.
- A query can tell racial guides from setting guides by `subType`.
- A character creation companion's `data.guide` can name a racial guide as well as a setting guide.
- The opening fields `data.theme`, `data.prologue` and `data.topothesia` stay on setting guides, and a racial guide that states one is an error.
