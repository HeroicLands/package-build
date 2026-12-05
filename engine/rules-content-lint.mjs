/*
 * Copyright (c) 2024-2026 Tom Rodriguez ("Toasty") — <toasty@heroiclands.org>
 * SPDX-License-Identifier: GPL-3.0-or-later
 */

/** Rules for the content tree's note vocabulary and addresses. */
export const CONTENT_LINT_RULES = Object.freeze([
    {
        code: "content.package-type",
        description: "A documentation package uses note types it can publish.",
    },
    {
        code: "content.empty-tree",
        description: "A content tree contains at least one content note.",
    },
    {
        code: "content.duplicate-address",
        description: "A note address identifies one note in its package.",
    },
]);
