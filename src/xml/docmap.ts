import { cleanWs } from "./util.ts";
export function buildDocMap(xmlText: string): Map<string, string> {
    const m = new Map<string, string>();

    const re =
        /((?:<!--[\s\S]*?-->\s*)+)<\s*(INPUT|OUTPUT|INTERNAL|CONSTANT)\b[^>]*\bname\s*=\s*(?:"([^"]+)"|'([^']+)')/gi;

    function isGarbageDoc(s: string): boolean {
        const t = cleanWs(s);
        if (!t) return true;
        if (/[<>]/.test(t)) return true;
        const u = t.toUpperCase();
        if (u.includes("EINGABEPARAMETER")) return true;
        if (u.includes("AUSGABEPARAMETER")) return true;
        if (u.includes("INTERNE FELDER")) return true;
        if (u.includes("STAND:")) return true;
        if (u.includes("ITZBUND")) return true;
        if (u.includes("BERLIN")) return true;
        return false;
    }

    function tidyDoc(s: string): string {
        let t = cleanWs(s);
        if (t.endsWith('\\"')) t = t.slice(0, -2);
        if (t.endsWith('"')) t = t.slice(0, -1);
        return t.trim();
    }

    function extractLastUsefulCommentBlock(block: string): string | undefined {
        const parts: string[] = [];
        const cre = /<!--([\s\S]*?)-->/g;
        let cm: RegExpExecArray | null;
        while ((cm = cre.exec(block)) !== null) parts.push(cm[1] ?? "");
        for (let i = parts.length - 1; i >= 0; i--) {
            const raw = parts[i];
            if (raw == null) continue;

            const candidate = tidyDoc(raw);
            if (!isGarbageDoc(candidate)) return candidate;
        }
        return undefined;
    }

    let match: RegExpExecArray | null;
    while ((match = re.exec(xmlText)) !== null) {
        const commentBlock = match[1] ?? "";
        const name = match[3] ?? match[4] ?? "";
        if (!name) continue;
        const doc = extractLastUsefulCommentBlock(commentBlock);
        if (!doc) continue;
        if (!m.has(name)) m.set(name, doc);
    }

    return m;
}