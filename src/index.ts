import { readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { parsePapXml } from "./parsexml.ts";
import {normalizeExecs} from "./normalize-execs.ts";
import {generateTs} from "./generate-ts.ts";


import {PAP_NAMES} from "./naming.ts"

const xmlPath = process.argv[2];
if (!xmlPath) {
    console.error("Usage: bun src/index.ts path/to/PAP.xml");
    process.exit(1);
}

const xml = readFileSync(xmlPath, "utf8");
const parsed = parsePapXml(xml);
const normalized = normalizeExecs(parsed);

const ts = generateTs(normalized, {
    pretty: true,
    naming: PAP_NAMES,
});

const outpath = "output"


mkdirSync(outpath, { recursive: true });
writeFileSync(outpath + "/pap2025.ts", ts, "utf8");


console.log(`Wrote ${outpath}/pap-normalized.json`);