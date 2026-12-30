/*
 * This file is part of HeroicLands.
 * Copyright (c) 2024-2027 Tom Rodriguez ("Toasty") — <toasty@heroiclands.org>
 * SPDX-License-Identifier: GPL-3.0-or-later
 */

import fs from "node:fs";
import path from "node:path";
import { channel } from "node:diagnostics_channel";
import { getHeapStatistics } from "node:v8";
import { threadId } from "node:worker_threads";

// Preloaded only by the consumer proof's full compile and its Node children.
const directory = process.env.CONSUMER_PROOF_MEMORY_DIR;
if (!directory) throw new Error("CONSUMER_PROOF_MEMORY_DIR is required");
const destination = path.join(directory, `node-${process.pid}-${threadId}.jsonl`);
const command = path.basename(process.argv[1] ?? "node");
let stage = "startup";
const record = (event) => {
    fs.appendFileSync(
        destination,
        `${JSON.stringify({
            time: new Date().toISOString(),
            pid: process.pid,
            ppid: process.ppid,
            threadId,
            command,
            stage,
            ...event,
            heapLimitBytes: getHeapStatistics().heap_size_limit,
            ...process.memoryUsage(),
            maxRssKiB: process.resourceUsage().maxRSS,
        })}\n`,
        { mode: 0o600 },
    );
};

channel("heroiclands.content.stage").subscribe((event) => {
    stage = event.stage;
    record(event);
});
record({ phase: "startup" });
setInterval(() => record({ phase: "sample" }), 10_000).unref();
process.on("exit", (code) => record({ phase: "exit", code }));
