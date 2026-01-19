// src/normalize-execs.ts
import type { PapNormalized } from "./parsexml.ts";
import { cleanWs } from "./xml/util.ts";

type Stmt =
    | { kind: "EVAL"; exec: string }
    | { kind: "EXECUTE"; method: string }
    | { kind: "IF"; expr: string; then: Stmt[]; else: Stmt[] };

function isObj(x: unknown): x is Record<string, unknown> {
    return !!x && typeof x === "object" && !Array.isArray(x);
}

function isStmt(x: unknown): x is Stmt {
    if (!isObj(x)) return false;
    const k = (x as any).kind;
    return k === "EVAL" || k === "EXECUTE" || k === "IF";
}

function normalizeVarLikeField(o: unknown, key: "@_default" | "@_value"): unknown {
    if (!isObj(o)) return o;
    const v = (o as any)[key];
    if (typeof v !== "string") return o;
    return { ...(o as any), [key]: normalizeExecString(v) };
}

function normalizeVarLikeList(list: unknown): any[] {
    if (!Array.isArray(list)) return [];
    return list.map((x) => normalizeVarLikeField(normalizeVarLikeField(x, "@_default"), "@_value")) as any[];
}

function normalizeOutputsBlock(outputs: unknown): any[] {
    if (!Array.isArray(outputs)) return [];
    return outputs.map((b: any) => {
        const outs = Array.isArray(b?.outputs) ? normalizeVarLikeList(b.outputs) : [];
        return { ...b, outputs: outs };
    });
}

function findMatchingParen(s: string, openIndex: number): number {
    let depth = 0;
    for (let i = openIndex; i < s.length; i++) {
        const ch = s.charAt(i);
        if (ch === "(") depth++;
        else if (ch === ")") {
            depth--;
            if (depth === 0) return i;
        }
    }
    return -1;
}

function normalizeEqualityOps(t: string): string {
    let s = t;

    // normalize spaced variants
    s = s.replace(/!\s*=\s*=\s*=/g, "!==");
    s = s.replace(/=\s*=\s*=/g, "===");
    s = s.replace(/!\s*=\s*=/g, "!=");
    s = s.replace(/=\s*=/g, "==");

    // repair overlong runs from earlier buggy passes
    s = s.replace(/!={3,}/g, "!==");
    s = s.replace(/={4,}/g, "===");

    // protect strict ops, then upgrade loose
    s = s.replace(/!==/g, "__NEQ3__").replace(/===/g, "__EQ3__");
    s = s.replace(/!=/g, "!==").replace(/==/g, "===");
    s = s.replace(/__NEQ3__/g, "!==").replace(/__EQ3__/g, "===");

    return s;
}

function normalizeBigDecimalValueOf(t: string): string {
    let s = t;
    let from = 0;

    while (true) {
        const idx = s.indexOf("BigDecimal.valueOf", from);
        if (idx === -1) break;

        let open = idx + "BigDecimal.valueOf".length;
        while (s.charAt(open) === " ") open++; // allow "valueOf ("

        if (s.charAt(open) !== "(") {
            from = idx + 1;
            continue;
        }

        const close = findMatchingParen(s, open);
        if (close === -1) break;

        const inner = s.slice(open + 1, close).trim();
        s = s.slice(0, idx) + `Decimal(${inner})` + s.slice(close + 1);

        from = idx + `Decimal(${inner})`.length;
    }

    return s;
}

function normalizeCmpComparisons(t: string): string {
    let s = t;
    let from = 0;

    while (true) {
        const idx = s.indexOf(".cmp(", from);
        if (idx === -1) break;

        // scan backwards to find the left expression start
        const leftEnd = idx;
        let leftStart = leftEnd - 1;
        while (leftStart >= 0) {
            const ch = s.charAt(leftStart);
            // allow identifiers, dots, brackets, parens
            if (!/[\w.\]\)\[]/.test(ch)) break;
            leftStart--;
        }
        leftStart++;

        const open = idx + ".cmp".length; // points at '('
        const close = findMatchingParen(s, open);
        if (close === -1) {
            // malformed; move on
            from = idx + 5;
            continue;
        }

        const tail = s.slice(close + 1);

        // must be directly compared to -1/0/1
        const m = /^\s*(===|!==|==|!=|<=|>=|<|>)\s*(-?1|0|1)\b/.exec(tail);
        if (!m) {
            // not a cmp-comparison pattern; skip past this .cmp(
            from = idx + 5;
            continue;
        }

        const left = cleanWs(s.slice(leftStart, leftEnd));
        const right = cleanWs(s.slice(open + 1, close));

        let op = m[1];
        const nRaw = m[2];
        const n = Number(nRaw);

        if (op === "==") op = "===";
        if (op === "!=") op = "!==";

        let repl: string;

        if (op === "===") {
            if (n < 0) repl = `${left}.cmp(${right}) < 0`;
            else if (n > 0) repl = `${left}.cmp(${right}) > 0`;
            else repl = `${left}.cmp(${right}) === 0`;
        } else if (op === "!==") {
            if (n < 0) repl = `${left}.cmp(${right}) >= 0`;
            else if (n > 0) repl = `${left}.cmp(${right}) <= 0`;
            else repl = `${left}.cmp(${right}) !== 0`;
        } else {
            repl = `${left}.cmp(${right}) ${op} ${nRaw}`;
        }

        const before = s.slice(0, leftStart);
        const after = tail.slice(m[0].length);
        s = before + repl + after;

        // continue scanning after the replacement we just inserted
        from = (before + repl).length;
    }

    return s;
}
function normalizeJavaBigDecimalCtor(t: string): string {
    let s = t;
    let from = 0;

    while (true) {
        const idx = s.indexOf("new", from);
        if (idx === -1) break;

        // match "new BigDecimal" or "new java.math.BigDecimal"
        const head = s.slice(idx);
        const m = /^new\s+(?:java\.math\.)?BigDecimal\s*/.exec(head);
        if (!m) {
            from = idx + 3;
            continue;
        }

        const open = idx + m[0].length; // should point at '('
        if (s.charAt(open) !== "(") {
            from = open + 1;
            continue;
        }

        const close = findMatchingParen(s, open);
        if (close === -1) break;

        const inner = cleanWs(s.slice(open + 1, close));
        s = s.slice(0, idx) + `Decimal(${inner})` + s.slice(close + 1);

        from = idx + `Decimal(${inner})`.length;
    }

    return s;
}

function normalizeJavaBigDecimalCalls(s: string): string {
    let t = cleanWs(s);

    t = normalizeJavaBigDecimalCtor(t);


    // constants
    t = t.replace(/\bBigDecimal\.ZERO\b/g, "Decimal(0)");
    t = t.replace(/\bBigDecimal\.ONE\b/g, "Decimal(1)");

    // rounding constants
    t = t.replace(/\bBigDecimal\.ROUND_DOWN\b/g, "Decimal.ROUND_DOWN");
    t = t.replace(/\bBigDecimal\.ROUND_UP\b/g, "Decimal.ROUND_UP");

    // BigDecimal.valueOf(x.longValue()) -> x.trunc()
    t = t.replace(
        /\bBigDecimal\.valueOf\s*\(\s*([A-Za-z_]\w*(?:\.[A-Za-z_]\w*|\[[^\]]+\])*)\s*\.\s*(?:longValue|intValue|shortValue|byteValue)\s*\(\s*\)\s*\)\b/g,
        "$1.trunc()"
    );

    // Decimal(x.longValue()) -> x.trunc()
    t = t.replace(
        /\bDecimal\s*\(\s*([^()]+?)\s*\.\s*(?:longValue|intValue|shortValue|byteValue)\s*\(\s*\)\s*\)\b/g,
        "$1.trunc()"
    );

    // BigDecimal.valueOf(...)
    t = normalizeBigDecimalValueOf(t);
    t = normalizeDecimalCtorWithIntegerValueCalls(t);

    return t;
}

function normalizeDecimalCtorWithIntegerValueCalls(t: string): string {
    let s = t;
    let from = 0;

    while (true) {
        const idx = s.indexOf("Decimal(", from);
        if (idx === -1) break;

        const open = idx + "Decimal".length; // points to '('
        if (s.charAt(open) !== "(") {
            from = idx + 7;
            continue;
        }

        const close = findMatchingParen(s, open);
        if (close === -1) break;

        const inner = cleanWs(s.slice(open + 1, close));

        // match "<expr>.longValue()" / intValue / ...
        const m = /^(.+?)\s*\.\s*(longValue|intValue|shortValue|byteValue)\s*\(\s*\)\s*$/.exec(inner);
        if (!m) {
            from = close + 1;
            continue;
        }

        const expr = cleanWs(m[1]);
        const before = s.slice(0, idx);
        const after = s.slice(close + 1);
        s = before + `${expr}.trunc()` + after;

        from = (before + `${expr}.trunc()`).length;
    }

    return s;
}


/**
 * Java BigDecimal divide/setScale/add/subtract/multiply -> Decimal.js chain.
 *
 * IMPORTANT: do NOT do any blind `.divide(` -> `.div(` here.
 * We rewrite:
 *  - x.divide(y, scale, ROUND_*) -> x.div(y).toDecimalPlaces(scale, ROUND_*)
 *  - x.divide(y) -> x.div(y)
 * (and we accept y containing parentheses, e.g. Decimal(KZTAB))
 */
function normalizeBigDecimalOps(t: string): string {
    let s = t;

    s = s.replace(
        /([A-Za-z_][\w.\[\]\(\)]+?)\s*\.\s*setScale\s*\(\s*(\d+)\s*,\s*Decimal\.ROUND_(DOWN|UP)\s*\)/g,
        "$1.toDecimalPlaces($2, Decimal.ROUND_$3)"
    );

    // allow divisor expression with parentheses: use [^,]+ instead of [^,()]+
    s = s.replace(
        /([A-Za-z_][\w.\[\]\(\)]+?)\s*\.\s*divide\s*\(\s*([^,]+?)\s*,\s*(\d+)\s*,\s*Decimal\.ROUND_(DOWN|UP)\s*\)/g,
        "$1.div($2).toDecimalPlaces($3, Decimal.ROUND_$4)"
    );

    // single-arg divide (simple cases) — still useful
    s = s.replace(
        /([A-Za-z_][\w.\[\]\(\)]+?)\s*\.\s*divide\s*\(\s*([^)]+?)\s*\)/g,
        "$1.div($2)"
    );

    s = s.replace(
        /([A-Za-z_][\w.\[\]\(\)]+?)\s*\.\s*multiply\s*\(\s*([^)]+?)\s*\)/g,
        "$1.mul($2)"
    );

    s = s.replace(
        /([A-Za-z_][\w.\[\]\(\)]+?)\s*\.\s*subtract\s*\(\s*([^)]+?)\s*\)/g,
        "$1.sub($2)"
    );

    s = s.replace(
        /([A-Za-z_][\w.\[\]\(\)]+?)\s*\.\s*add\s*\(\s*([^)]+?)\s*\)/g,
        "$1.add($2)"
    );

    return s;
}

/**
 * A paren-aware conversion for any remaining *single-argument* `.divide(expr)` calls.
 * This catches nested cases that regex misses (e.g. KVZ.div(...).divide(ZAHL100)).
 *
 * It will NOT touch multi-arg divides (comma at top level), so 3-arg Java divides
 * remain for normalizeBigDecimalOps to handle.
 */
function normalizeRemainingSingleArgDivideToDiv(t: string): string {
    let s = t;
    let from = 0;

    while (true) {
        const idx = s.indexOf(".divide", from);
        if (idx === -1) break;

        const open = s.indexOf("(", idx);
        if (open === -1) break;

        const between = s.slice(idx, open);
        if (!/\.divide\s*$/.test(between)) {
            from = open + 1;
            continue;
        }

        const close = findMatchingParen(s, open);
        if (close === -1) break;

        const inner = s.slice(open + 1, close);

        // detect top-level comma (multi-arg call) and skip those
        let depth = 0;
        let topComma = false;
        for (let i = 0; i < inner.length; i++) {
            const ch = inner[i];
            if (ch === "(") depth++;
            else if (ch === ")") depth--;
            else if (ch === "," && depth === 0) {
                topComma = true;
                break;
            }
        }

        if (!topComma) {
            // `.divide` -> `.div` (keep the same "(...)")
            s = s.slice(0, idx) + ".div" + s.slice(open);
            from = idx + 4; // after ".div"
        } else {
            from = close + 1;
        }
    }

    return s;
}

function normalizeDotOpsEverywhere(t: string): string {
    let s = t;

    // Safe dot-op rewrites ONLY. Never touch divide here.
    s = s.replace(/\.\s*multiply\s*\(/g, ".mul(");
    s = s.replace(/\.\s*subtract\s*\(/g, ".sub(");
    s = s.replace(/\.\s*add\s*\(/g, ".add(");
    s = s.replace(/\.\s*setScale\s*\(/g, ".toDecimalPlaces(");
    s = s.replace(/\.\s*compareTo\s*\(/g, ".cmp(");

    return s;
}

function normalizeArrayInitializer(t: string): string {
    let s = t;
    if (!/[{}]/.test(s)) return s;

    s = s.replace(/^\s*\{\s*/g, "[");
    s = s.replace(/\s*\}\s*$/g, "]");

    s = s.replace(/\[\s*/g, "[");
    s = s.replace(/\s*\]/g, "]");

    return s;
}

function normalizeSyntacticWhitespace(t: string): string {
    let s = t;

    // Normalize comma spacing
    s = s.replace(/\s*,\s*/g, ", ");

    // Normalize boolean ops
    s = s.replace(/\s*&&\s*/g, " && ");
    s = s.replace(/\s*\|\|\s*/g, " || ");

    // Optional: remove spaces just inside parentheses, but KEEP outside spacing intact:
    // "(  x" -> "(x", "x  )" -> "x)"
    // This won't turn "= (" into "=("
    s = s.replace(/\(\s+/g, "(");
    s = s.replace(/\s+\)/g, ")");

    return s;
}

function normalizeAssignmentWhitespace(t: string): string {
    let s = t;

    // Protect comparison operators and strict equality
    s = s
        .replace(/!==/g, "__NEQ3__")
        .replace(/===/g, "__EQ3__")
        .replace(/<=/g, "__LE__")
        .replace(/>=/g, "__GE__")
        .replace(/!=/g, "__NEQ2__")
        .replace(/==/g, "__EQ2__");

    // Normalize single '=' spacing (assignments)
    s = s.replace(/\s*=\s*/g, " = ");

    // Restore protected operators
    s = s
        .replace(/__NEQ3__/g, "!==")
        .replace(/__EQ3__/g, "===")
        .replace(/__LE__/g, "<=")
        .replace(/__GE__/g, ">=")
        .replace(/__NEQ2__/g, "!=")
        .replace(/__EQ2__/g, "==");

    return s;
}

function normalizeEqParenSpacing(t: string): string {
    // Only touches assignment-like "=(", not "==(" etc.
    // We'll protect comparison operators first (same trick as earlier).
    let s = t;

    s = s
        .replace(/!==/g, "__NEQ3__")
        .replace(/===/g, "__EQ3__")
        .replace(/<=/g, "__LE__")
        .replace(/>=/g, "__GE__")
        .replace(/!=/g, "__NEQ2__")
        .replace(/==/g, "__EQ2__");

    // Now it's safe to normalize "=("
    s = s.replace(/\s*=\s*\(/g, " = (");

    s = s
        .replace(/__NEQ3__/g, "!==")
        .replace(/__EQ3__/g, "===")
        .replace(/__LE__/g, "<=")
        .replace(/__GE__/g, ">=")
        .replace(/__NEQ2__/g, "!=")
        .replace(/__EQ2__/g, "==");

    return s;
}

/**
 * Normalize Java-ish expressions from PAP XML into clean Decimal.js-ish expressions.
 * Goal: produce valid output without relying on a post-hoc "leftovers detector".
 */
function normalizeExecString(exec: string): string {
    let t = cleanWs(exec);

    t = normalizeAssignmentWhitespace(t);
    t = normalizeSyntacticWhitespace(t);

    t = normalizeJavaBigDecimalCalls(t);
    t = normalizeBigDecimalOps(t);
    t = normalizeRemainingSingleArgDivideToDiv(t);
    t = normalizeDotOpsEverywhere(t);

    t = normalizeEqualityOps(t);
    t = normalizeCmpComparisons(t);
    t = normalizeAssignmentWhitespace(t);
    t = normalizeEqParenSpacing(t);
    t = normalizeSyntacticWhitespace(t)
    return cleanWs(t);
}

function normalizeStmt(stmt: unknown): unknown {
    if (!isStmt(stmt)) return stmt;

    if (stmt.kind === "EVAL") {
        if (typeof stmt.exec !== "string") return stmt;
        return { ...stmt, exec: normalizeExecString(stmt.exec) };
    }

    if (stmt.kind === "IF") {
        const expr = typeof stmt.expr === "string" ? normalizeExecString(stmt.expr) : stmt.expr;
        const thenArr = Array.isArray(stmt.then) ? stmt.then.map(normalizeStmt) : [];
        const elseArr = Array.isArray(stmt.else) ? stmt.else.map(normalizeStmt) : [];
        return { ...stmt, expr, then: thenArr, else: elseArr };
    }

    return stmt;
}

function normalizeConstantsArrayValues(constants: any[]): any[] {
    if (!Array.isArray(constants)) return [];

    return constants.map((c: any) => {
        if (!isObj(c)) return c;

        const next: any = { ...c };

        for (const k of ["@_default", "@_value"] as const) {
            const v = next[k];
            if (typeof v !== "string") continue;

            let s = v;

            if (k === "@_value") s = normalizeArrayInitializer(s);

            next[k] = normalizeExecString(s);
        }

        return next;
    });
}

export function normalizeExecs(out: PapNormalized): PapNormalized {
    const main = Array.isArray((out as any).main) ? (out as any).main.map(normalizeStmt) : [];
    const methods = Array.isArray((out as any).methods)
        ? (out as any).methods.map((m: any) => ({
            ...m,
            statements: Array.isArray(m?.statements) ? m.statements.map(normalizeStmt) : [],
        }))
        : [];

    const inputs = normalizeVarLikeList((out as any).inputs);
    const internals = normalizeVarLikeList((out as any).internals);
    const outputs = normalizeOutputsBlock((out as any).outputs);

    const constantsRaw = Array.isArray((out as any).constants) ? (out as any).constants : [];
    const constants = normalizeConstantsArrayValues(constantsRaw);

    return { ...(out as any), main, methods, inputs, outputs, internals, constants } as PapNormalized;
}