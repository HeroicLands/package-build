/*
 * This file is part of HeroicLands.
 * Copyright (c) 2024-2027 Tom Rodriguez ("Toasty") — <toasty@heroiclands.org>
 * SPDX-License-Identifier: GPL-3.0-or-later
 */

/**
 * The date every reproducible archive entry carries.
 *
 * @module
 */

/** The earliest instant a zip entry's date field can hold. */
const ZIP_EPOCH_MS = Date.UTC(1980, 0, 1);

/**
 * The timestamp stamped on every archive entry: `SOURCE_DATE_EPOCH` (seconds)
 * when set to a number, otherwise 1980-01-01T00:00:00Z. A value earlier than
 * 1980 is raised to it, which is as early as a zip can record.
 *
 * @returns {Date} The entry date.
 */
export function archiveDate() {
    const seconds = Number(process.env.SOURCE_DATE_EPOCH);
    const ms =
        process.env.SOURCE_DATE_EPOCH && Number.isFinite(seconds) ? seconds * 1000 : ZIP_EPOCH_MS;
    return new Date(Math.max(ms, ZIP_EPOCH_MS));
}
