/*
 * This file is part of HeroicLands.
 * Copyright (c) 2024-2027 Tom Rodriguez ("Toasty") — <toasty@heroiclands.org>
 * SPDX-License-Identifier: GPL-3.0-or-later
 */

import { createHash } from "node:crypto";
import { spawn } from "node:child_process";
import { Readable } from "node:stream";
import { pipeline } from "node:stream/promises";

const PROTOCOL = "cdn-receive-v1";
const RESPONSE_LIMIT = 65536;

/** Run one receiver command over a restricted SSH alias. */
export async function receiverSsh(
    alias,
    command,
    input = [],
    timeoutMs = 30000,
    spawnProcess = spawn,
) {
    const child = spawnProcess(
        "ssh",
        [
            "-o",
            "BatchMode=yes",
            "-o",
            "StrictHostKeyChecking=yes",
            "-o",
            "ConnectTimeout=15",
            "--",
            alias,
            ...command,
        ],
        { stdio: ["pipe", "pipe", "pipe"] },
    );
    let output = Buffer.alloc(0);
    let exceeded = false;
    child.stdout.on("data", (chunk) => {
        if (output.length + chunk.length > RESPONSE_LIMIT) {
            exceeded = true;
            child.kill();
        } else output = Buffer.concat([output, chunk]);
    });
    child.stderr.resume();
    const closed = new Promise((resolve, reject) => {
        child.once("error", reject);
        child.once("close", (code, signal) => resolve({ code, signal }));
    });
    let timedOut = false;
    const timer = setTimeout(() => {
        timedOut = true;
        child.kill("SIGKILL");
        child.stdin.destroy();
    }, timeoutMs);
    let writeError;
    try {
        await pipeline(Readable.from(input), child.stdin);
    } catch (error) {
        writeError = error;
        child.kill("SIGKILL");
    }
    let result;
    try {
        result = await closed;
    } finally {
        clearTimeout(timer);
    }
    if (writeError || timedOut || exceeded || result.code !== 0 || result.signal)
        throw new Error("internal CDN receiver command failed or returned an incomplete response");
    return output;
}

function response(bytes) {
    if (!Buffer.isBuffer(bytes) || bytes.length > RESPONSE_LIMIT)
        throw new Error("invalid receiver response");
    const text = new TextDecoder("utf-8", { fatal: true }).decode(bytes);
    if (!/^[^\r\n]+\n$/.test(text)) throw new Error("invalid receiver response");
    const value = JSON.parse(text);
    if (!value || typeof value !== "object" || Array.isArray(value))
        throw new Error("invalid receiver response");
    return value;
}

function validPath(name) {
    return (
        typeof name === "string" &&
        name.length <= 1024 &&
        /^[\x20-\x7e]+$/.test(name) &&
        !name.includes("\\") &&
        name.split("/").every((part) => part && part !== "." && part !== ".." && part.length <= 255)
    );
}

/** Create an opt-in client for the receiver protocol. */
export function receiverClient(alias, { run = receiverSsh } = {}) {
    if (typeof alias !== "string" || !/^[A-Za-z0-9][A-Za-z0-9_.-]*$/.test(alias))
        throw new Error("invalid internal CDN receiver SSH alias");
    return {
        async send(packageName, operation, objects) {
            if (
                typeof packageName !== "string" ||
                !/^[a-z0-9][a-z0-9-]{0,127}$/.test(packageName) ||
                !["publish", "prune"].includes(operation)
            )
                throw new Error("invalid receiver package or operation");
            if (!Array.isArray(objects) || objects.length === 0)
                throw new Error("receiver inventory is empty");
            const names = new Set();
            const files = objects.map(({ path, body }) => {
                if (!validPath(path) || names.has(path) || !Buffer.isBuffer(body))
                    throw new Error("invalid receiver inventory");
                names.add(path);
                return {
                    path,
                    size: body.length,
                    sha256: createHash("sha256").update(body).digest("hex"),
                };
            });
            for (const name of names) {
                const parts = name.split("/");
                for (let i = 1; i < parts.length; i++)
                    if (names.has(parts.slice(0, i).join("/")))
                        throw new Error("overlapping receiver paths");
            }
            const capabilities = response(await run(alias, [PROTOCOL, "capabilities"]));
            const limits = [
                "maxManifestBytes",
                "maxFiles",
                "maxFileBytes",
                "maxTotalBytes",
                "timeoutSeconds",
            ];
            if (
                capabilities.protocol !== PROTOCOL ||
                !Array.isArray(capabilities.packages) ||
                !capabilities.packages.includes(packageName) ||
                !Array.isArray(capabilities.operations) ||
                !capabilities.operations.includes(operation) ||
                limits.some(
                    (key) => !Number.isSafeInteger(capabilities[key]) || capabilities[key] <= 0,
                )
            )
                throw new Error("internal CDN receiver does not support this transaction");
            const manifest = Buffer.from(`${JSON.stringify({ files })}\n`);
            if (
                manifest.length > capabilities.maxManifestBytes ||
                files.length > capabilities.maxFiles ||
                files.some(({ size }) => size > capabilities.maxFileBytes) ||
                files.reduce((sum, { size }) => sum + size, 0) > capabilities.maxTotalBytes
            )
                throw new Error("internal CDN receiver inventory exceeds its limits");
            const receipt = response(
                await run(
                    alias,
                    [PROTOCOL, packageName, operation],
                    [manifest, ...objects.map(({ body }) => body)],
                    Math.min(capabilities.timeoutSeconds + 30, 3600) * 1000,
                ),
            );
            if (
                receipt.protocol !== PROTOCOL ||
                receipt.package !== packageName ||
                receipt.operation !== operation ||
                receipt.files !== files.length ||
                !Number.isSafeInteger(receipt.pruned) ||
                receipt.pruned < 0 ||
                (operation === "publish" && receipt.pruned !== 0)
            )
                throw new Error("invalid internal CDN receiver receipt");
            return receipt;
        },
    };
}

/** Publish a complete package inventory through the receiver. */
export async function publishReceiverPlan({
    receiver,
    packageName,
    plan,
    prune = false,
    dryRun = false,
}) {
    if (!receiver) throw new Error("internal pruning requires a configured CDN receiver");
    if (prune && !plan.uploads.length) throw new Error("cannot prune an empty picture inventory");
    if (
        typeof packageName !== "string" ||
        !/^[a-z0-9][a-z0-9-]{0,127}$/.test(packageName) ||
        plan.set?.set?.package !== packageName
    )
        throw new Error("invalid CDN package scope");
    const prefix = `${packageName}/`;
    const entries = [...plan.uploads, plan.set];
    if (entries.some((entry) => !entry?.key.startsWith(prefix)))
        throw new Error("invalid CDN package scope");
    const objects = entries.map((entry) => ({
        path: entry.key.slice(prefix.length),
        body: entry.body,
    }));
    if (dryRun) return null;
    return receiver.send(packageName, prune ? "prune" : "publish", objects);
}
