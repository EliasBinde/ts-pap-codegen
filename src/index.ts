import { readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { parsePapXml } from "./parsexml.ts";
import {normalizeExecs} from "./normalize-execs.ts";
import {generateTs} from "./generate-ts.ts";

const xmlPath = process.argv[2];
if (!xmlPath) {
    console.error("Usage: bun src/index.ts path/to/PAP.xml");
    process.exit(1);
}

const xml = readFileSync(xmlPath, "utf8");
const out0 = parsePapXml(xml);
const out1 = normalizeExecs(out0);

const ts = generateTs(out1);
writeFileSync("codegen-out/pap.ts", ts, "utf8");

const out = out0

mkdirSync("codegen-out", { recursive: true });
writeFileSync("codegen-out/pap-parsed.json", JSON.stringify(out0, null, 2), "utf8");
writeFileSync("codegen-out/pap-whitespace.json", JSON.stringify(out1, null, 2), "utf8");

console.log("PAP:", out.pap);
console.log("");
console.log("Summary:");
console.log(" inputs    :", out.inputs.length, "(sample:", out.inputs[0] ?? null, ")");
console.log(" outputs   :", out.outputs.map((o: any) => `${o.type}:${o.outputs.length}`).join(", "));
console.log(" internals :", out.internals.length, "(sample:", out.internals[0] ?? null, ")");
console.log(" constants :", out.constants.length, "(sample:", out.constants[0] ?? null, ")");
console.log(" methods   :", out.methods.length, "(sample:", out.methods[0]?.name ?? null, ")");
console.log(" main stmts:", out.main.length, "(sample:", out.main[0] ?? null, ")");
console.log("");
console.log("Wrote codegen-out/pap-normalized.json");