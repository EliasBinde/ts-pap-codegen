import { attrsOfEntry, cleanWs, isObj } from "./util.ts";

export function normalizeDefaultAttr(a: Record<string, any>): Record<string, any> {
    if (!isObj(a)) return a;
    if (a["@_default"] == null && a["@_defaul"] != null) {
        const { ["@_defaul"]: def, ...rest } = a;
        return { ...rest, "@_default": def };
    }
    return a;
}

export function mapTypeToTs(a: Record<string, any>): Record<string, any> {
    if (!isObj(a)) return a;
    const t = a["@_type"];
    if (typeof t !== "string") return a;
    if (t === "int" || t === "double") a["@_tsType"] = "number";
    else if (t === "BigDecimal") a["@_tsType"] = "Decimal";
    else if (t === "BigDecimal[]") a["@_tsType"] = "Decimal[]";
    else a["@_tsType"] = t;
    return a;
}

export function normalizeVarLikeAttrs(a: Record<string, any>): Record<string, any> {
    a = normalizeDefaultAttr(a);
    a = mapTypeToTs(a);

    if (a["@_name"] != null) a["@_name"] = cleanWs(a["@_name"]);
    if (a["@_type"] != null) a["@_type"] = cleanWs(a["@_type"]);
    if (a["@_default"] != null) a["@_default"] = cleanWs(a["@_default"]);
    if (a["@_value"] != null) a["@_value"] = cleanWs(a["@_value"]);

    return a;
}

export function collectVarLikes(arr: any[], tag: string, docByName: Map<string, string>): any[] {
    const out: any[] = [];
    if (!Array.isArray(arr)) return out;

    for (let i = 0; i < arr.length; i++) {
        const n = arr[i];
        if (!isObj(n) || !(tag in n)) continue;

        const a = normalizeVarLikeAttrs(attrsOfEntry(n, tag));

        if (tag === "INPUT") {
            a["@_optional"] = a["@_default"] != null;
        } else {
            delete a["@_optional"];
        }

        const name = typeof a["@_name"] === "string" ? a["@_name"] : undefined;
        if (name) {
            const doc = docByName.get(name);
            if (doc) a["@_doc"] = doc;
        }
        out.push(a);
    }

    return out;
}