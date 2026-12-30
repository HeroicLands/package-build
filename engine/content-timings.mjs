/*
 * This file is part of HeroicLands.
 * Copyright (c) 2024-2027 Tom Rodriguez ("Toasty") — <toasty@heroiclands.org>
 * SPDX-License-Identifier: GPL-3.0-or-later
 */

import { channel } from "node:diagnostics_channel";

const stageChannel = channel("heroiclands.content.stage");

/** Sequential, nested stage accounting for one content invocation. */
export function createContentTimings() {
    const started = performance.now();
    let changed = started;
    const stack = ["orchestration"];
    const stages = new Map();
    const hits = new Map();
    const account = () => {
        const now = performance.now();
        const name = stack.at(-1);
        stages.set(name, (stages.get(name) ?? 0) + now - changed);
        changed = now;
    };
    // Ending a stage also ends any stage opened inside it and left open.
    const begin = (name) => {
        account();
        const depth = stack.length;
        stack.push(name);
        if (stageChannel.hasSubscribers) stageChannel.publish({ phase: "start", stage: name });
        return () => {
            if (stack.length <= depth) return;
            account();
            stack.length = depth;
            if (stageChannel.hasSubscribers)
                stageChannel.publish({ phase: "end", stage: stack.at(-1), completed: name });
        };
    };
    return {
        /** @template T @param {string} name @param {() => T} work @returns {T} */
        sync(name, work) {
            const stop = begin(name);
            try {
                return work();
            } finally {
                stop();
            }
        },
        /** @template T @param {string} name @param {() => Promise<T>|T} work @returns {Promise<T>} */
        async measure(name, work) {
            const stop = begin(name);
            try {
                return await work();
            } finally {
                stop();
            }
        },
        /**
         * Open a stage that runs until the returned function is called, or
         * until the stage it was opened in ends.
         * @param {string} name
         * @returns {() => void}
         */
        start(name) {
            return begin(name);
        },
        /** @param {string} name */
        hit(name) {
            hits.set(name, (hits.get(name) ?? 0) + 1);
        },
        snapshot() {
            account();
            return {
                totalMs: changed - started,
                stages: Object.fromEntries(stages),
                hits: Object.fromEntries(hits),
            };
        },
    };
}
