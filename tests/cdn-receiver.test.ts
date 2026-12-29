/*
 * This file is part of HeroicLands.
 * Copyright (c) 2024-2027 Tom Rodriguez ("Toasty") — <toasty@heroiclands.org>
 * SPDX-License-Identifier: GPL-3.0-or-later
 */
import { describe, expect, it, vi } from "vitest";
import { spawn } from "node:child_process";
import { receiverClient, receiverSsh, publishReceiverPlan } from "../engine/cdn-receiver.mjs";

const line = (value: unknown) => Buffer.from(`${JSON.stringify(value)}\n`);
const caps = {
    protocol: "cdn-receive-v1",
    packages: ["thalorna"],
    operations: ["publish", "prune"],
    maxManifestBytes: 8388608,
    maxFiles: 50000,
    maxFileBytes: 2147483648,
    maxTotalBytes: 21474836480,
    timeoutSeconds: 1800,
};
const files = [
    { path: "images/art.webp", body: Buffer.from("abc") },
    { path: "art.json", body: Buffer.from("{}") },
];
const receipt = {
    protocol: "cdn-receive-v1",
    package: "thalorna",
    operation: "prune",
    files: 2,
    pruned: 1,
};

describe("internal CDN receiver client", () => {
    it("sends the complete inventory in manifest order and verifies the receipt", async () => {
        const run = vi.fn().mockResolvedValueOnce(line(caps)).mockResolvedValueOnce(line(receipt));
        await expect(
            receiverClient("cdn-receiver", { run }).send("thalorna", "prune", files),
        ).resolves.toEqual(receipt);
        expect(run.mock.calls[0]).toEqual(["cdn-receiver", ["cdn-receive-v1", "capabilities"]]);
        const [alias, command, payload] = run.mock.calls[1];
        expect(alias).toBe("cdn-receiver");
        expect(command).toEqual(["cdn-receive-v1", "thalorna", "prune"]);
        expect(JSON.parse(payload[0].toString())).toEqual({
            files: [
                {
                    path: "images/art.webp",
                    size: 3,
                    sha256: "ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad",
                },
                {
                    path: "art.json",
                    size: 2,
                    sha256: "44136fa355b3678a1146ad16f7e8649e94fb4fc21fe77e8310c060f61caaff8a",
                },
            ],
        });
        expect(payload.slice(1)).toEqual(files.map(({ body }) => body));
    });

    it.each(["-host", "host;command", "user@host", "host:cdn"])(
        "refuses unsafe alias %s",
        (alias) => {
            expect(() => receiverClient(alias)).toThrow(/alias/);
        },
    );

    it.each(["../art", "/art", "images//art", "images/../art", "a\\b", "a\nb", "x".repeat(1025)])(
        "refuses unsafe path %s",
        async (path) => {
            const run = vi.fn();
            await expect(
                receiverClient("host", { run }).send("thalorna", "prune", [
                    { path, body: Buffer.alloc(0) },
                ]),
            ).rejects.toThrow();
            expect(run).not.toHaveBeenCalled();
        },
    );

    it("refuses duplicate and overlapping inventory paths", async () => {
        const run = vi.fn();
        const client = receiverClient("host", { run });
        for (const names of [
            ["a", "a"],
            ["a", "a/b"],
        ])
            await expect(
                client.send(
                    "thalorna",
                    "prune",
                    names.map((path) => ({ path, body: Buffer.alloc(0) })),
                ),
            ).rejects.toThrow();
        expect(run).not.toHaveBeenCalled();
    });

    it.each([
        { ...caps, protocol: "other" },
        { ...caps, packages: ["other"] },
        { ...caps, operations: ["publish"] },
        { ...caps, maxFiles: 1 },
        { ...caps, maxManifestBytes: 1 },
        { ...caps, maxFileBytes: 1 },
        { ...caps, maxTotalBytes: 1 },
    ])("refuses an unsupported capability or inventory limit", async (capability) => {
        const run = vi.fn().mockResolvedValue(line(capability));
        await expect(
            receiverClient("host", { run }).send("thalorna", "prune", files),
        ).rejects.toThrow();
        expect(run).toHaveBeenCalledTimes(1);
    });

    it.each([
        { ...receipt, protocol: "other" },
        { ...receipt, package: "other" },
        { ...receipt, operation: "publish" },
        { ...receipt, files: 1 },
        { ...receipt, pruned: -1 },
    ])("refuses a mismatched receipt", async (value) => {
        const run = vi.fn().mockResolvedValueOnce(line(caps)).mockResolvedValueOnce(line(value));
        await expect(
            receiverClient("host", { run }).send("thalorna", "prune", files),
        ).rejects.toThrow();
    });

    it("refuses malformed output and transport failures", async () => {
        for (const result of [Buffer.from("{}"), Buffer.from("{}\n{}\n"), Buffer.alloc(65537)]) {
            const run = vi.fn().mockResolvedValue(result);
            await expect(
                receiverClient("host", { run }).send("thalorna", "publish", files),
            ).rejects.toThrow();
        }
        const run = vi.fn().mockRejectedValue(new Error("exit 1"));
        await expect(
            receiverClient("host", { run }).send("thalorna", "publish", files),
        ).rejects.toThrow();
    });
});

describe("receiver SSH process cleanup", () => {
    function stalledProcess() {
        const child = spawn(process.execPath, ["-e", "setInterval(() => {}, 1000)"], {
            stdio: ["pipe", "pipe", "pipe"],
        });
        return child;
    }

    it("terminates and reaps a process that exceeds the deadline", async () => {
        let child: ReturnType<typeof spawn> | undefined;
        const start = () => (child = stalledProcess());
        await expect(receiverSsh("fixture", ["capabilities"], [], 100, start)).rejects.toThrow();
        expect(child?.signalCode).toBe("SIGKILL");
    });

    it("terminates and reaps a process when input fails", async () => {
        let child: ReturnType<typeof spawn> | undefined;
        const start = () => (child = stalledProcess());
        async function* brokenInput() {
            yield Buffer.from("header");
            throw new Error("fixture input failure");
        }
        await expect(
            receiverSsh("fixture", ["publish"], brokenInput(), 5000, start),
        ).rejects.toThrow();
        expect(child?.signalCode).toBe("SIGKILL");
    });
});

describe("receiver publication dispatch", () => {
    const plan = {
        uploads: [{ key: "thalorna/images/art.webp", body: Buffer.from("art") }],
        set: { key: "thalorna/art.json", body: Buffer.from("{}"), set: { package: "thalorna" } },
    };
    it("sends every picture and the set in one prune transaction", async () => {
        const receiver = { send: vi.fn().mockResolvedValue({ pruned: 1 }) };
        await publishReceiverPlan({ receiver, packageName: "thalorna", plan, prune: true });
        expect(receiver.send).toHaveBeenCalledWith("thalorna", "prune", [
            { path: "images/art.webp", body: Buffer.from("art") },
            { path: "art.json", body: Buffer.from("{}") },
        ]);
    });
    it("does not contact the receiver in a publish dry run", async () => {
        const receiver = { send: vi.fn() };
        await expect(
            publishReceiverPlan({ receiver, packageName: "thalorna", plan, dryRun: true }),
        ).resolves.toBeNull();
        expect(receiver.send).not.toHaveBeenCalled();
    });
    it("does not contact the receiver in a prune dry run", async () => {
        const receiver = { send: vi.fn() };
        await publishReceiverPlan({
            receiver,
            packageName: "thalorna",
            plan,
            prune: true,
            dryRun: true,
        });
        expect(receiver.send).not.toHaveBeenCalled();
    });
    it("refuses an absent receiver, empty pictures and a different package", async () => {
        const receiver = { send: vi.fn() };
        await expect(
            publishReceiverPlan({ receiver: null, packageName: "thalorna", plan, prune: true }),
        ).rejects.toThrow();
        await expect(
            publishReceiverPlan({
                receiver,
                packageName: "thalorna",
                plan: { ...plan, uploads: [] },
                prune: true,
            }),
        ).rejects.toThrow();
        await expect(
            publishReceiverPlan({ receiver, packageName: "other", plan, prune: true }),
        ).rejects.toThrow();
        expect(receiver.send).not.toHaveBeenCalled();
    });
});
