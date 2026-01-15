import { parseXmlPreserveOrder } from "./xml/xml.ts";
import { attrsOfEntry, cleanWs, findTagArray, findTagEntry, tagChildren, isObj } from "./xml/util.ts";
import { normalizeVarLikeAttrs, collectVarLikes } from "./xml/varlike.ts";
import { buildDocMap } from "./xml/docmap.ts";
import { cleanStmt, normalizeStatements } from "./xml/stmts.ts";

export type PapNormalized = {
    pap: any;
    inputs: any[];
    outputs: { type: string; outputs: any[] }[];
    internals: any[];
    constants: any[];
    main: any[];
    methods: { name: string; statements: any[] }[];
};

export function parsePapXml(xml: string): PapNormalized {
    const root = parseXmlPreserveOrder(xml);
    const docByName = buildDocMap(xml);

    const papEntry = findTagEntry(root, "PAP");
    if (!papEntry) throw new Error("No <PAP> found.");

    const papArr = tagChildren(papEntry, "PAP") ?? [];

    const out: PapNormalized = {
        pap: normalizeVarLikeAttrs(attrsOfEntry(papEntry, "PAP")),
        inputs: [],
        outputs: [],
        internals: [],
        constants: [],
        main: [],
        methods: [],
    };

    const variablesArr = findTagArray(papArr, "VARIABLES");
    if (variablesArr) {
        const inputsEntry = findTagEntry(variablesArr, "INPUTS");
        const inputsArr = tagChildren(inputsEntry, "INPUTS");
        if (inputsArr) out.inputs.push(...collectVarLikes(inputsArr, "INPUT", docByName));

        const outputsEntries = Array.isArray(variablesArr)
            ? variablesArr.filter((n: any) => isObj(n) && "OUTPUTS" in n)
            : [];

        for (const outBlockEntry of outputsEntries) {
            const blockArr = tagChildren(outBlockEntry, "OUTPUTS") ?? [];
            const blockAttrs = attrsOfEntry(outBlockEntry, "OUTPUTS");
            const outputsInside = collectVarLikes(blockArr, "OUTPUT", docByName);
            out.outputs.push({
                type: cleanWs(blockAttrs["@_type"] ?? blockAttrs.type),
                outputs: outputsInside,
            });
        }

        const internalsEntry = findTagEntry(variablesArr, "INTERNALS");
        const internalsArr = tagChildren(internalsEntry, "INTERNALS");
        if (internalsArr) out.internals.push(...collectVarLikes(internalsArr, "INTERNAL", docByName));
    }

    const constantsEntry = findTagEntry(papArr, "CONSTANTS");
    const constantsArr = tagChildren(constantsEntry, "CONSTANTS");
    if (constantsArr) out.constants.push(...collectVarLikes(constantsArr, "CONSTANT", docByName));

    const methodsEntry = findTagEntry(papArr, "METHODS");
    const methodsArr = tagChildren(methodsEntry, "METHODS");
    if (methodsArr) {
        const mainEntry = findTagEntry(methodsArr, "MAIN");
        const mainArr = tagChildren(mainEntry, "MAIN");
        if (mainArr) out.main = normalizeStatements(mainArr).map(cleanStmt);

        const methodEntries = Array.isArray(methodsArr)
            ? methodsArr.filter((n: any) => isObj(n) && "METHOD" in n)
            : [];

        for (const mEntry of methodEntries) {
            const ma = attrsOfEntry(mEntry, "METHOD");
            const mArr = tagChildren(mEntry, "METHOD") ?? [];
            out.methods.push({
                name: cleanWs(ma["@_name"] ?? ma.name),
                statements: normalizeStatements(mArr).map(cleanStmt),
            });
        }
    }

    return out;
}