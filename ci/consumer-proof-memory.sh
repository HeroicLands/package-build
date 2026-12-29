#!/usr/bin/env bash
# This file is part of HeroicLands.
# Copyright (c) 2026-2027 Tom Rodriguez ("Toasty") — <toasty@heroiclands.org>
# SPDX-License-Identifier: GPL-3.0-or-later

set -euo pipefail

phase="${1:?Expected before or after}"
case "$phase" in before|after) ;; *) exit 1 ;; esac
evidence="$RUNNER_TEMP/consumer-proof-memory"
mkdir -p "$evidence"
slice=/system.slice/system-giteacontent.slice
service="$slice/gitea-runner-build.service"
current=$(awk -F: '$1 == "0" { print $3 }' /proc/self/cgroup)
case "$current" in
    "$service"|"$service"/*) ;;
    *) printf 'Expected the build runner cgroup, found %s\n' "$current" >&2; exit 1 ;;
esac

# These service and slice counters include other admitted content jobs.
expect_metric() {
    local group="$1" metric="$2" expected="$3" actual
    actual=$(cat "/sys/fs/cgroup$group/$metric")
    if [ "$actual" != "$expected" ]; then
        printf '%s/%s: expected %s, found %s\n' "$group" "$metric" "$expected" "$actual" >&2
        return 1
    fi
}
{
    printf 'Shared full compile profile; current cgroup: %s\n' "$current"
    for group in "$service" "$slice"; do
        printf 'cgroup: %s\n' "$group"
        for metric in memory.high memory.max memory.swap.max memory.current memory.peak memory.events; do
            printf '%s\n' "$metric"
            cat "/sys/fs/cgroup$group/$metric"
        done
        expect_metric "$group" memory.high 34359738368
        expect_metric "$group" memory.max 40802189312
        expect_metric "$group" memory.swap.max max
    done
} | tee "$evidence/$phase.txt"
