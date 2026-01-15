export type AnyNode = any;

export function isObj(x: any): x is Record<string, any> {
    return !!x && typeof x === "object" && !Array.isArray(x);
}

export function cleanWs(v: any): any {
    if (typeof v !== "string") return v;
    return v.trim().replace(/\s+/g, " ");
}

export function findTagEntry(nodes: AnyNode, tag: string): Record<string, any> | undefined {
    if (Array.isArray(nodes)) {
        for (const n of nodes) {
            if (isObj(n) && tag in n) return n;
        }
        return undefined;
    }
    if (isObj(nodes)) {
        if (tag in nodes) return nodes;
    }
    return undefined;
}

export function tagChildren(entry: Record<string, any> | undefined, tag: string): any[] | undefined {
    if (!entry) return undefined;
    const v = entry[tag];
    return Array.isArray(v) ? v : undefined;
}

export function attrsOfEntry(entry: Record<string, any> | undefined, tag?: string): Record<string, any> {
    if (!entry) return {};
    if (isObj(entry[":@"])) return entry[":@"];
    if (tag) {
        const children = tagChildren(entry, tag);
        if (Array.isArray(children)) {
            for (const n of children) {
                if (isObj(n) && isObj(n[":@"])) return n[":@"];
            }
        }
    }
    return {};
}

export function findTagArray(nodes: AnyNode, tag: string): any[] | undefined {
    const entry = findTagEntry(nodes, tag);
    if (!entry) return undefined;
    return tagChildren(entry, tag);
}