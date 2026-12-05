/*
 * Copyright (c) 2024-2026 Tom Rodriguez ("Toasty") — <toasty@heroiclands.org>
 * SPDX-License-Identifier: GPL-3.0-or-later
 */

import { createDiagnosticRuleRegistry } from "./diagnostic-rules.mjs";
import { ART_DIAGNOSTIC_RULES } from "./rules-art.mjs";
import { ART_PROVENANCE_DIAGNOSTIC_RULES } from "./rules-art-provenance.mjs";
import { CONTENT_INDEX_RULES } from "./rules-content-index.mjs";
import { CONTENT_LINT_RULES } from "./rules-content-lint.mjs";

/**
 * Create the registry used by package-build and participating external guards.
 *
 * @param {import("./diagnostic-rules.mjs").DiagnosticRule[]} [externalRules] - Rules supplied by guards.
 * @returns {import("./diagnostic-rules.mjs").DiagnosticRuleRegistry} Declared diagnostic rules.
 */
export function createPackageDiagnosticRuleRegistry(externalRules = []) {
    return createDiagnosticRuleRegistry([
        ...ART_DIAGNOSTIC_RULES,
        ...ART_PROVENANCE_DIAGNOSTIC_RULES,
        ...CONTENT_INDEX_RULES,
        ...CONTENT_LINT_RULES,
        ...externalRules,
    ]);
}
