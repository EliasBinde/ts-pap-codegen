// ===== src/generate-ts.ts =====
import type { PapNormalized } from "./parsexml.ts";

/**
 * Generate a runnable TypeScript module from the normalized PAP JSON.
 * Assumptions:
 * - out is already normalized (Decimal(...) etc), so we treat exec/expr as "TS-ish"
 * - We generate ONE public function: computePAP(inputs) -> outputs grouped by OUTPUTS/@type
 * - Everything lives in one mutable scope object `s`
 */
export type GenerateTsOptions = {
    pretty?: boolean;
    naming?: Record<string, string>; // PAP_NAME -> prettyName
};

export function generateTs(out: PapNormalized, opts: GenerateTsOptions = {}): string {
    const pretty = !!opts.pretty;
    const naming = opts.naming ?? {};

    const inputs = Array.isArray((out as any).inputs) ? (out as any).inputs : [];
    const internals = Array.isArray((out as any).internals) ? (out as any).internals : [];
    const constants = Array.isArray((out as any).constants) ? (out as any).constants : [];
    const outputsBlocks = Array.isArray((out as any).outputs) ? (out as any).outputs : [];
    const methods = Array.isArray((out as any).methods) ? (out as any).methods : [];
    const main = Array.isArray((out as any).main) ? (out as any).main : [];

    const methodNames = new Set<string>(methods.map((m: any) => String(m?.name ?? "")).filter(Boolean));
    const knownVarNames = new Set<string>();

    for (const v of inputs) knownVarNames.add(String(v?.["@_name"] ?? ""));
    for (const v of internals) knownVarNames.add(String(v?.["@_name"] ?? ""));
    for (const v of constants) knownVarNames.add(String(v?.["@_name"] ?? ""));
    for (const b of outputsBlocks) {
        const outs = Array.isArray(b?.outputs) ? b.outputs : [];
        for (const v of outs) knownVarNames.add(String(v?.["@_name"] ?? ""));
    }

    // reserved identifiers we should never prefix with s.
    const reserved = new Set<string>([
        "Decimal",
        "Math",
        "Number",
        "String",
        "Boolean",
        "Date",
        "Array",
        "Object",
        "BigInt",
        "console",
        "true",
        "false",
        "null",
        "undefined",
        "NaN",
        "Infinity",
        "let",
        "const",
        "var",
        "if",
        "else",
        "return",
        "typeof",
        "instanceof",
        "new",
        "in",
        "await",
        "async",
        "switch",
        "case",
        "break",
        "continue",
        "for",
        "while",
        "do",
        "try",
        "catch",
        "finally",
        "throw",
        "function",
    ]);

    function isValidIdent(s: string): boolean {
        return /^[A-Za-z_]\w*$/.test(s);
    }

    const usedPretty = new Map<string, string>(); // pretty -> original

    function nameOf(original: string): string {
        if (!pretty) return original;
        const mapped = naming[original];
        if (!mapped) return original;
        if (!isValidIdent(mapped)) {
            throw new Error(`Invalid pretty name for ${original}: ${mapped}`);
        }
        const prev = usedPretty.get(mapped);
        if (prev && prev !== original) {
            throw new Error(`Pretty name collision: ${original} and ${prev} -> ${mapped}`);
        }
        usedPretty.set(mapped, original);
        return mapped;
    }

    function docLines(v: any): string[] {
        const raw = v?.["@_doc"];
        if (raw == null) return [];
        const s = String(raw).trim();
        if (!s) return [];
        return s.split(/\r?\n/).map((x) => x.trim()).filter(Boolean);
    }

    function emitJsDoc(v: any, indent: string): string {
        const lines = docLines(v);
        if (!lines.length) return "";
        const out: string[] = [];
        out.push(`${indent}/**`);
        for (const l of lines) out.push(`${indent} * ${l.replace(/\*\//g, "* /")}`);
        out.push(`${indent} */`);
        return out.join("\n") + "\n";
    }

    const varMetaByName = new Map<string, any>();
    for (const v of inputs) varMetaByName.set(String(v?.["@_name"] ?? ""), v);
    for (const v of internals) varMetaByName.set(String(v?.["@_name"] ?? ""), v);
    for (const v of constants) varMetaByName.set(String(v?.["@_name"] ?? ""), v);
    for (const b of outputsBlocks) {
        const outs = Array.isArray(b?.outputs) ? b.outputs : [];
        for (const v of outs) varMetaByName.set(String(v?.["@_name"] ?? ""), v);
    }

    function isNumLike(s: string): boolean {
        return /^-?(?:\d+(?:\.\d+)?|\.\d+)$/.test(s.trim());
    }

    function tsLiteralForDefault(v: any): string | undefined {
        const tsType = String(v?.["@_tsType"] ?? v?.["@_type"] ?? "");
        const def = v?.["@_default"];
        if (def == null) return undefined;

        if (tsType === "number") {
            const raw = String(def).trim();
            if (!raw) return "0";
            if (!isNumLike(raw)) return "0";
            return raw;
        }
        return String(def).trim();
    }

    function tsLiteralForValue(v: any): string | undefined {
        const val = v?.["@_value"];
        if (val == null) return undefined;
        return String(val).trim();
    }

    function rewriteTables(e: string): string {
        // Ensure array indexing isn't "possibly undefined" in TS.
        // Works because PAP tables are bounded and we prefer throwing on generator/runtime bugs.
        return e
            .replace(/\bs\.(TAB[1-5])\s*\[\s*s\.J\s*\]/g, "at(s.$1, s.J)")
            .replace(/\bs\.(TAB[1-5])\s*\[\s*s\.K\s*\]/g, "at(s.$1, s.K)");
    }

    function rewriteExpr(expr: string): string {
        // Prefix known variables/constants with `s.`.
        // - Do NOT touch reserved keywords/builtins
        // - Do NOT touch method names
        // - Do NOT touch property names after a dot (e.g. Decimal.ROUND_DOWN, foo.add)
        const prefixed = expr.replace(/\b[A-Za-z_]\w*\b/g, (name, offset) => {
            if (reserved.has(name)) return name;
            if (methodNames.has(name)) return name;
            if (!knownVarNames.has(name)) return name;

            const prev = offset > 0 ? expr[offset - 1] : "";
            if (prev === ".") return name;

            return `s.${name}`;
        });

        return rewriteTables(prefixed);
    }

    function emitStmt(stmt: any, indent: string): string {
        if (!stmt || typeof stmt !== "object") return "";

        if (stmt.kind === "EXECUTE") {
            const m = String(stmt.method ?? "").trim();
            if (!m) return "";
            return `${indent}${m}(s);\n`;
        }

        if (stmt.kind === "EVAL") {
            const exec = String(stmt.exec ?? "");
            // Expected normalized form: "NAME = RHS"
            const m = /^\s*([A-Za-z_]\w*)\s*=\s*([\s\S]+?)\s*$/.exec(exec);
            if (!m) {
                return `${indent}// UNPARSED EVAL: ${exec.replace(/\n/g, " ")}\n`;
            }
            const lhs = m[1]!;
            const rhs = m[2]!;
            return `${indent}s.${lhs} = ${rewriteExpr(rhs)};\n`;
        }

        if (stmt.kind === "IF") {
            const expr = String(stmt.expr ?? "");
            const thenArr = Array.isArray(stmt.then) ? stmt.then : [];
            const elseArr = Array.isArray(stmt.else) ? stmt.else : [];

            let out = "";
            out += `${indent}if (${rewriteExpr(expr)}) {\n`;
            for (const s2 of thenArr) out += emitStmt(s2, indent + "  ");
            out += `${indent}}`;
            if (elseArr.length) {
                out += ` else {\n`;
                for (const s2 of elseArr) out += emitStmt(s2, indent + "  ");
                out += `${indent}}\n`;
            } else {
                out += `\n`;
            }
            return out;
        }

        return "";
    }

    function tsTypeOf(v: any): string {
        const t = String(v?.["@_tsType"] ?? v?.["@_type"] ?? "unknown");
        if (t === "number") return "number";
        if (t === "Decimal") return "Decimal";
        if (t === "Decimal[]") return "Decimal[]";
        return "any";
    }

    const requiredInputs = inputs
        .filter((v: any) => v?.["@_optional"] === false)
        .map((v: any) => String(v?.["@_name"] ?? ""))
        .filter(Boolean);

    const outputTypeToNames = new Map<string, string[]>();
    for (const b of outputsBlocks) {
        const type = String(b?.type ?? b?.["@_type"] ?? "").trim() || "DEFAULT";
        const outs = Array.isArray(b?.outputs) ? b.outputs : [];
        const names = outs.map((v: any) => String(v?.["@_name"] ?? "")).filter(Boolean);
        outputTypeToNames.set(type, names);
    }

    const lines: string[] = [];

    // ---- Header/runtime (FIXED typings)
    lines.push(`/* eslint-disable @typescript-eslint/no-explicit-any */`);
    lines.push(`// AUTO-GENERATED from PAP XML (normalized JSON)`);
    lines.push(`// This file is generated; edits may be overwritten.`);
    lines.push(``);
    lines.push(`import DecimalJs from "decimal.js";`);
    lines.push(``);
    lines.push(`export type Decimal = DecimalJs;`);
    lines.push(``);
    lines.push(`// Callable wrapper so normalized expressions like Decimal(0) keep working`);
    lines.push(`export const Decimal = Object.assign(`);
    lines.push(`  (x: DecimalJs.Value) => new DecimalJs(x),`);
    lines.push(`  {`);
    lines.push(`    ROUND_DOWN: DecimalJs.ROUND_DOWN as DecimalJs.Rounding,`);
    lines.push(`    ROUND_UP: DecimalJs.ROUND_UP as DecimalJs.Rounding,`);
    lines.push(`  }`);
    lines.push(
        `) as ((x: DecimalJs.Value) => DecimalJs) & { ROUND_DOWN: DecimalJs.Rounding; ROUND_UP: DecimalJs.Rounding };`,
    );
    lines.push(``);
    lines.push(`function at<T>(arr: readonly T[], idx: number): T {`);
    lines.push(`  const v = arr[idx];`);
    lines.push(`  if (v === undefined) throw new Error(\`Table index out of range: \${idx}\`);`);
    lines.push(`  return v;`);
    lines.push(`}`);
    lines.push(``);

    // ---- Input type (pretty names if enabled)
    lines.push(`export type PapInputs = {`);
    for (const v of inputs) {
        const orig = String(v?.["@_name"] ?? "");
        if (!orig) continue;
        const jsdoc = emitJsDoc(v, "  ");
        if (jsdoc) lines.push(jsdoc.trimEnd());
        lines.push(`  ${nameOf(orig)}: ${tsTypeOf(v)};`);
    }
    lines.push(`};`);
    lines.push(``);

    // ---- Outputs type: grouped by XML OUTPUTS block type (pretty names if enabled)
    for (const [type, names] of outputTypeToNames.entries()) {
        const iface = `PapOutputs_${safeIdent(type)}`;
        lines.push(`export type ${iface} = {`);
        for (const orig of names) {
            const meta = varMetaByName.get(orig);
            const jsdoc = emitJsDoc(meta, "  ");
            if (jsdoc) lines.push(jsdoc.trimEnd());
            lines.push(`  ${nameOf(orig)}: Decimal;`);
        }
        lines.push(`};`);
        lines.push(``);
    }

    lines.push(`export type PapOutputs = {`);
    for (const type of outputTypeToNames.keys()) {
        lines.push(`  ${safeIdent(type)}: PapOutputs_${safeIdent(type)};`);
    }
    lines.push(`};`);
    lines.push(``);

    // ---- Internals / constants types (kept internal, unchanged names)
    // NOTE: We intentionally do NOT rename internal state or constants in codegen,
    //       because expressions are emitted against PAP identifiers.
    lines.push(`type Internals = {`);
    for (const v of internals) {
        const name = String(v?.["@_name"] ?? "");
        if (!name) continue;
        const jsdoc = emitJsDoc(v, "  ");
        if (jsdoc) lines.push(jsdoc.trimEnd());
        lines.push(`  ${name}: ${tsTypeOf(v)};`);
    }
    lines.push(`};`);
    lines.push(``);

    lines.push(`type Constants = {`);
    for (const v of constants) {
        const name = String(v?.["@_name"] ?? "");
        if (!name) continue;
        const jsdoc = emitJsDoc(v, "  ");
        if (jsdoc) lines.push(jsdoc.trimEnd());
        lines.push(`  ${name}: ${tsTypeOf(v)};`);
    }
    lines.push(`};`);
    lines.push(``);

    lines.push(`type FlatOutputs = {`);
    for (const names of outputTypeToNames.values()) {
        for (const n of names) {
            const meta = varMetaByName.get(n);
            const jsdoc = emitJsDoc(meta, "  ");
            if (jsdoc) lines.push(jsdoc.trimEnd());
            lines.push(`  ${n}: Decimal;`);
        }
    }
    lines.push(`};`);
    lines.push(``);

    lines.push(`type Scope = Internals & Constants & FlatOutputs;`);
    lines.push(``);

    // ---- Constants init
    lines.push(`const CONST: Constants = {`);
    for (const v of constants) {
        const name = String(v?.["@_name"] ?? "");
        if (!name) continue;
        const tsType = String(v?.["@_tsType"] ?? v?.["@_type"] ?? "");
        const val = tsLiteralForValue(v);
        if (val == null) {
            lines.push(`  ${name}: ${tsType === "Decimal[]" ? "[]" : "Decimal(0)"},`);
            continue;
        }
        lines.push(`  ${name}: ${val},`);
    }
    lines.push(`};`);
    lines.push(``);

    // ---- Defaults init (note: defaults use PAP/original names)
    lines.push(`const DEFAULT_INPUTS: Record<string, any> = {`);
    for (const v of inputs) {
        const name = String(v?.["@_name"] ?? "");
        if (!name) continue;
        const d = tsLiteralForDefault(v);
        if (d == null) continue;
        lines.push(`  ${name}: ${d},`);
    }
    lines.push(`};`);
    lines.push(``);

    lines.push(`const DEFAULT_INTERNALS: Partial<Internals> = {`);
    for (const v of internals) {
        const name = String(v?.["@_name"] ?? "");
        if (!name) continue;
        const d = tsLiteralForDefault(v);
        if (d == null) continue;
        lines.push(`  ${name}: ${d},`);
    }
    lines.push(`};`);
    lines.push(``);

    lines.push(`const DEFAULT_OUTPUTS: Partial<FlatOutputs> = {`);
    for (const names of outputTypeToNames.values()) {
        for (const n of names) lines.push(`  ${n}: Decimal(0),`);
    }
    lines.push(`};`);
    lines.push(``);

    // ---- Methods
    for (const m of methods) {
        const name = String(m?.name ?? "").trim();
        if (!name) continue;
        const stmts = Array.isArray(m?.statements) ? m.statements : [];
        lines.push(`function ${name}(s: Scope & Record<string, any>): void {`);
        for (const st of stmts) lines.push(emitStmt(st, "  ").trimEnd());
        lines.push(`}`);
        lines.push(``);
    }

    // ---- Main compute function
    lines.push(`export function computePAP(inputs: Partial<PapInputs>): PapOutputs {`);
    lines.push(`  // required input checks (accept pretty or raw keys)`);
    for (const req of requiredInputs) {
        const prettyReq = nameOf(req);
        if (pretty && prettyReq !== req) {
            lines.push(`  if ((inputs as any).${req} == null && (inputs as any).${prettyReq} == null && (DEFAULT_INPUTS as any).${req} == null) {`);
            lines.push(`    throw new Error("Missing required input: ${prettyReq} (aka ${req})");`);
            lines.push(`  }`);
        } else {
            lines.push(`  if ((inputs as any).${req} == null && (DEFAULT_INPUTS as any).${req} == null) {`);
            lines.push(`    throw new Error("Missing required input: ${req}");`);
            lines.push(`  }`);
        }
    }
    lines.push(``);

    // Build scope using PAP names
    lines.push(`  const s: (Scope & Record<string, any>) = {`);
    lines.push(`    ...(CONST as any),`);
    lines.push(`    ...(DEFAULT_OUTPUTS as any),`);
    lines.push(`    ...(DEFAULT_INTERNALS as any),`);
    lines.push(`    ...(DEFAULT_INPUTS as any),`);
    lines.push(`  } as any;`);
    lines.push(``);

    // Apply user inputs: accept both raw PAP keys and pretty keys (pretty wins)
    lines.push(`  // apply user inputs (raw PAP keys and/or pretty keys if enabled)`);
    for (const v of inputs) {
        const orig = String(v?.["@_name"] ?? "");
        if (!orig) continue;
        const p = nameOf(orig);

        // raw assignment
        lines.push(`  if ((inputs as any).${orig} != null) (s as any).${orig} = (inputs as any).${orig};`);

        // pretty assignment wins if present
        if (pretty && p !== orig) {
            lines.push(`  if ((inputs as any).${p} != null) (s as any).${orig} = (inputs as any).${p};`);
        }
    }
    lines.push(``);

    for (const st of main) {
        lines.push(emitStmt(st, "  ").trimEnd());
    }

    lines.push(`  return {`);
    for (const [type, names] of outputTypeToNames.entries()) {
        lines.push(`    ${safeIdent(type)}: {`);
        for (const orig of names) {
            lines.push(`      ${nameOf(orig)}: s.${orig},`);
        }
        lines.push(`    },`);
    }
    lines.push(`  };`);
    lines.push(`}`);
    lines.push(``);

    return lines.join("\n");
}

function safeIdent(type: string): string {
    const t = String(type || "DEFAULT").trim();
    const cleaned = t.replace(/[^A-Za-z0-9_]/g, "_");
    if (/^[A-Za-z_]/.test(cleaned)) return cleaned;
    return `T_${cleaned}`;
}