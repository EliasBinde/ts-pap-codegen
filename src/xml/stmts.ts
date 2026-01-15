import { attrsOfEntry, cleanWs, findTagArray, isObj } from "./util.ts";

export function cleanStmt(stmt: any): any {
    if (!stmt || typeof stmt !== "object") return stmt;
    if (stmt.kind === "EVAL") return { ...stmt, exec: cleanWs(stmt.exec) };
    if (stmt.kind === "EXECUTE") return { ...stmt, method: cleanWs(stmt.method) };
    if (stmt.kind === "IF") {
        return {
            ...stmt,
            expr: cleanWs(stmt.expr),
            then: Array.isArray(stmt.then) ? stmt.then.map(cleanStmt) : [],
            else: Array.isArray(stmt.else) ? stmt.else.map(cleanStmt) : [],
        };
    }
    return stmt;
}

export function normalizeStatements(nodes: any[]): any[] {
    const stmts: any[] = [];
    if (!Array.isArray(nodes)) return stmts;

    for (const n of nodes) {
        if (!isObj(n)) continue;

        if ("EXECUTE" in n) {
            const a = attrsOfEntry(n, "EXECUTE");
            stmts.push({ kind: "EXECUTE", method: cleanWs(a["@_method"] ?? a.method) });
            continue;
        }

        if ("EVAL" in n) {
            const a = attrsOfEntry(n, "EVAL");
            stmts.push({ kind: "EVAL", exec: cleanWs(a["@_exec"] ?? a.exec) });
            continue;
        }

        if ("IF" in n) {
            const a = attrsOfEntry(n, "IF");
            const ifArr = Array.isArray(n.IF) ? n.IF : [];
            const thenArr = findTagArray(ifArr, "THEN") ?? [];
            const elseArr = findTagArray(ifArr, "ELSE") ?? [];
            stmts.push({
                kind: "IF",
                expr: cleanWs(a["@_expr"] ?? a.expr),
                then: normalizeStatements(thenArr),
                else: normalizeStatements(elseArr),
            });

        }
    }

    return stmts;
}