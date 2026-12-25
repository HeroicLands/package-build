/*
 * This file is part of the Song of Heroic Lands (SoHL) system for Foundry VTT.
 * Copyright (c) 2024-2026 Tom Rodriguez ("Toasty") — <toasty@heroiclands.org>
 *
 * SPDX-License-Identifier: GPL-3.0-or-later
 */

/**
 * Serve artwork archives to the builds a test runs, and remove the shared
 * cache a test used.
 *
 * A build expands each declared archive into the shared download cache and
 * keeps no ZIP there, so a test hands the build its archive through `fetch`.
 * The expanded directories are read-only, so a plain recursive removal of a
 * test's temporary tree fails on them.
 */
import fs from "node:fs";
import path from "node:path";
import { vi } from "vitest";

const served = new Map<string, Buffer>();
const realFetch = globalThis.fetch;

// Every other request goes to the real `fetch`.
async function archiveFetch(input: string | URL | Request, init?: RequestInit): Promise<Response> {
    const url =
        typeof input === "string" ? input
        : input instanceof URL ? input.href
        : input.url;
    const bytes = served.get(url);
    return bytes ? new Response(bytes) : realFetch(input, init);
}

/** Answer every request for `url` with `bytes` until {@link stopServingArchives}. */
export function serveArchive(url: string, bytes: Buffer) {
    served.set(url, bytes);
    vi.stubGlobal("fetch", archiveFetch);
    return url;
}

/** Stop answering requests for `url`. */
export function withdrawArchive(url: string) {
    served.delete(url);
}

/** Forget every served archive and restore the global `fetch`. */
export function stopServingArchives() {
    served.clear();
    vi.unstubAllGlobals();
}

function makeWritable(target: string) {
    const info = fs.lstatSync(target, { throwIfNoEntry: false });
    if (!info?.isDirectory()) return;
    fs.chmodSync(target, 0o700);
    for (const entry of fs.readdirSync(target, { withFileTypes: true }))
        if (entry.isDirectory()) makeWritable(path.join(target, entry.name));
}

/** Remove a temporary tree, read-only expanded archives included. */
export function removeTreeSync(target: string) {
    makeWritable(target);
    fs.rmSync(target, { recursive: true, force: true });
}
