/*
 * This file is part of HeroicLands.
 * Copyright (c) 2026-2027 Tom Rodriguez ("Toasty") — <toasty@heroiclands.org>
 * SPDX-License-Identifier: GPL-3.0-or-later
 */

import { randomBytes } from "node:crypto";
import { describe, expect, it } from "vitest";
import { crc32 } from "../engine/art-archive.mjs";

const table = Uint32Array.from({ length: 256 }, (_, value) => {
    for (let bit = 0; bit < 8; bit++) value = (value >>> 1) ^ (value & 1 ? 0xedb88320 : 0);
    return value;
});

function reference(chunks: Uint8Array[]): number {
    let state = 0xffffffff;
    for (const chunk of chunks)
        for (const byte of chunk) state = (state >>> 8) ^ table[(state ^ byte) & 255];
    return (state ^ 0xffffffff) >>> 0;
}

describe("art archive crc32", () => {
    it("matches the table-driven CRC-32 across chunk boundaries", () => {
        const data = randomBytes(10_000);
        const chunks = [data.subarray(0, 1), data.subarray(1, 4097), data.subarray(4097)];
        let crc = 0;
        for (const chunk of chunks) crc = crc32(crc, chunk);
        expect(crc).toBe(reference(chunks));
    });

    it("gives 0 for no bytes and the standard check value for 123456789", () => {
        expect(crc32(0, new Uint8Array())).toBe(0);
        expect(crc32(0, Buffer.from("123456789"))).toBe(0xcbf43926);
    });
});
