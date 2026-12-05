/*
 * Copyright (c) 2024-2026 Tom Rodriguez ("Toasty")
 * SPDX-License-Identifier: GPL-3.0-or-later
 */

/** Diagnostic rules emitted by SQL table preparation and rendering. */
export const SQL_TABLE_RULES = Object.freeze([
    { code: "table.sql-attribute-unknown", description: "SQL fence attributes are recognized." },
    { code: "table.sql-allow-empty-boolean", description: "SQL allow-empty uses a Boolean." },
    { code: "table.sql-key-invalid", description: "SQL key uses an accepted value." },
    {
        code: "table.sql-section-level-invalid",
        description: "SQL section level is from one through six.",
    },
    { code: "table.sql-layout-invalid", description: "SQL layout is recognized." },
    {
        code: "table.sql-layout-column-required",
        description: "An SQL layout selects its required columns.",
    },
    {
        code: "table.sql-key-table-layout",
        description: "SQL key applies to a dictionary or glossary.",
    },
    {
        code: "table.sql-file-reference",
        description: "SQL queries select notes without file references.",
    },
    { code: "table.sql-reference-invalid", description: "An SQL reference is an Address." },
    {
        code: "table.sql-reference-context",
        description: "An SQL reference has a complete Address context.",
    },
    {
        code: "table.sql-cell-object-list",
        description: "An SQL table cell does not contain a list of objects.",
    },
    { code: "table.sql-cell-object", description: "An SQL table cell does not contain an object." },
    {
        code: "table.sql-render-column-required",
        description: "An SQL table selects a rendered column.",
    },
    {
        code: "table.sql-empty",
        description: "An SQL table selects at least one row unless allowed empty.",
    },
]);
