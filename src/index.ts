// ===== src/index.ts =====
import { readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { basename, extname, join } from "node:path";
import { parsePapXml } from "./parsexml.ts";
import { normalizeExecs } from "./normalize-execs.ts";
import { generateTs } from "./generate-ts.ts";
import { PAP_NAMES } from "./naming.ts";

type Args = {
    inPath: string;
    outDir: string;
    outFile: string;
    pretty: boolean;
};

function usage(): never {
    console.error(
        [
            "Usage:",
            "  bun src/index.ts <path/to/PAP.xml> [--out output] [--file pap.ts] [--pretty|--no-pretty]",
            "",
            "Options:",
            "  -i, --in       Input XML path (optional if provided as first positional arg)",
            "  -o, --out      Output directory (default: output)",
            "  -f, --file     Output TS filename (default: derived from input name, e.g. pap2025.ts)",
            "      --pretty   Enable naming mapping (default: true)",
            "      --no-pretty Disable naming mapping",
        ].join("\n"),
    );
    process.exit(1);
}

function parseArgs(argv: string[]): Args {
    const flags: Record<string, string | boolean> = {};
    const positionals: string[] = [];

    for (let i = 0; i < argv.length; i++) {
        const a = argv[i]!;
        if (!a.startsWith("-")) {
            positionals.push(a);
            continue;
        }

        if (a === "--pretty") {
            flags.pretty = true;
            continue;
        }
        if (a === "--no-pretty") {
            flags.pretty = false;
            continue;
        }

        const next = argv[i + 1];
        const needsValue = a === "-i" || a === "--in" || a === "-o" || a === "--out" || a === "-f" || a === "--file";
        if (needsValue) {
            if (next == null || next.startsWith("-")) usage();
            if (a === "-i" || a === "--in") flags.in = next;
            if (a === "-o" || a === "--out") flags.out = next;
            if (a === "-f" || a === "--file") flags.file = next;
            i++;
            continue;
        }

        // unknown flag
        usage();
    }

    const inPath = String(flags.in ?? positionals[0] ?? "");
    if (!inPath) usage();

    const outDir = String(flags.out ?? "output");

    const derivedBase = basename(inPath, extname(inPath)); // e.g. "PAP_2025"
    const derivedFile = `${derivedBase}.ts`;

    const outFile = String(flags.file ?? derivedFile);

    const pretty =
        typeof flags.pretty === "boolean"
            ? flags.pretty
            : true; // default

    return { inPath, outDir, outFile, pretty };
}

function main() {
    const args = parseArgs(process.argv.slice(2));

    const xml = readFileSync(args.inPath, "utf8");
    const parsed = parsePapXml(xml);
    const normalized = normalizeExecs(parsed);

    const ts = generateTs(normalized, {
        pretty: args.pretty,
        naming: PAP_NAMES,
    });

    mkdirSync(args.outDir, { recursive: true });
    const outPath = join(args.outDir, args.outFile);
    writeFileSync(outPath, ts, "utf8");

    console.log(`Wrote ${outPath}`);
}

main();