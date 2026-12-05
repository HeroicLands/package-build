/*
 * Copyright (c) 2024-2026 Tom Rodriguez ("Toasty")
 * SPDX-License-Identifier: GPL-3.0-or-later
 */
import { findSqlBlocks, prepareSqlTables } from "../../engine/sql-tables.mjs";

const blocks = findSqlBlocks("```sql\nSELECT 1\n```");
const rule: string = blocks[0].findings[0].rule;
const message: string = blocks[0].findings[0].message;
const prepared = await prepareSqlTables({}, []);
const result = prepared.get("note")?.[0];
const resultRule: string | undefined = result?.rule;
const emptyRule: string | undefined = result?.emptyRule;
const findingRule: string | undefined = result?.findings?.[0].rule;
void [rule, message, resultRule, emptyRule, findingRule];
