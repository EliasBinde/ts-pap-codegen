# ts-pap-codegen

Generates a TypeScript wage tax calculator from the Programmablaufplan (PAP) that the German Federal Ministry of Finance publishes as XML for each year.

The ministry's XML holds the whole Lohnsteuer algorithm as Java expressions on `BigDecimal`. This tool translates it into one TypeScript module on [decimal.js](https://github.com/MikeMcl/decimal.js) with typed inputs and outputs, so a new year is a new XML file and not a hand port.

## Use

    pnpm install
    node src/index.ts Lohnsteuer2026.xml            # writes output/Lohnsteuer2026.ts

Needs Node 22.18 or later (it runs the TypeScript sources directly), or Bun.

| Option | Default | |
|---|---|---|
| `-o`, `--out` | `output` | Output directory |
| `-f`, `--file` | input name with `.ts` | Output file name |
| `--no-pretty` | | Keep only the ministry's field names (`RE4`, `STKL`, ...) |

The XML for 2026 is at <https://www.bmf-steuerrechner.de/jakarta.faces.resource/daten/xmls/Lohnsteuer2026.xml.xhtml>. `output/` holds the generated modules for 2025 and 2026.

## The generated module

```ts
import { computePAP, Decimal } from "./output/Lohnsteuer2026.ts";

const result = computePAP({
    payPeriod: 2,                         // LZZ: month
    taxClass: 1,                          // STKL
    grossWageCents: Decimal(350000),      // RE4
    healthAddOnRatePct: Decimal(2.5),     // KVZ
});

result.STANDARD.wageTaxCents;             // LSTLZZ
```

Inputs take the ministry's names or the English ones from `src/naming.ts`. Amounts are in cents, as in the PAP. The field comments are the ministry's own and stay in German.

## Status

- Handles the PAP of 2025 and 2026. A statement it cannot translate stops the run.
- `test-one.ts` prints nine sample cases for 2026. There is no automated comparison against the ministry's calculator yet.
- TypeScript is the only target so far.

Check the results before you pay anybody with them. No warranty, see `LICENSE`.

## License

MIT. The PAP itself is an official work of the Bundesministerium der Finanzen.
