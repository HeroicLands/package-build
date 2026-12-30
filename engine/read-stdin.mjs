/*
 * This file is part of HeroicLands.
 * Copyright (c) 2024-2027 Tom Rodriguez ("Toasty") — <toasty@heroiclands.org>
 * SPDX-License-Identifier: GPL-3.0-or-later
 */

/**
 * Reads standard input to its end as UTF-8 text.
 *
 * The stream is read asynchronously, so a pipe whose writer is slower than the
 * reader, or a non-blocking descriptor, delivers the whole input instead of
 * failing with `EAGAIN`.
 *
 * @param {NodeJS.ReadableStream} [stream] The stream to drain; standard input by default.
 * @returns {Promise<string>} The complete input.
 */
export async function readStdin(stream = process.stdin) {
    stream.setEncoding("utf8");
    let text = "";
    for await (const chunk of stream) text += chunk;
    return text;
}
