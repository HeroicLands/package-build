/*
 * This file is part of HeroicLands.
 * Copyright (c) 2024-2027 Tom Rodriguez ("Toasty") — <toasty@heroiclands.org>
 * SPDX-License-Identifier: GPL-3.0-or-later
 */

import YAML from "yaml";

// The top-level vocabulary itself is declared beside the other two closed
// regions, so the lint, the formatter and the reference read one list.
export {
    NOTE_TOP_LEVEL_FIELDS,
    NOTE_TOP_LEVEL_KEYS,
    NOTE_TOP_LEVEL_KEY_SET,
} from "./note-vocabulary.mjs";

// The single-string name keys, beside the language form lists they are told
// apart from.
export { CHARACTER_NAME_KEYS, NOTE_NAME_KEYS } from "./name-forms.mjs";

/** Return authored keys from an opening YAML frontmatter map. */
export function authoredNoteKeys(markdown) {
    const source = markdown.match(/^---\r?\n([\s\S]*?)\r?\n---(?:\r?\n|$)/)?.[1];
    if (source === undefined) return [];
    const document = YAML.parseDocument(source);
    if (document.errors.length || !YAML.isMap(document.contents)) return [];
    return document.contents.items.map((pair) => String(pair.key?.value));
}
