// test-cases.ts
import { computePAP, Decimal } from "./codegen-out/pap"; // <- adjust path

type Case = {
    name: string;
    inputs: any; // Partial<PapInputs>
};

function cents(nEuro: number) {
    // euros -> cents (integer)
    return Decimal(Math.round(nEuro * 100));
}

function show(out: any) {
    // print cents outputs as numbers for easy eyeballing
    const STANDARD = out.STANDARD;
    const DBA = out.DBA;
    return {
        STANDARD: {
            LSTLZZ: Number(STANDARD.LSTLZZ),
            SOLZLZZ: Number(STANDARD.SOLZLZZ),
            BK: Number(STANDARD.BK),
            STS: Number(STANDARD.STS),
            SOLZS: Number(STANDARD.SOLZS),
            BKS: Number(STANDARD.BKS),
        },
        DBA: {
            VFRB: Number(DBA.VFRB),
            WVFRB: Number(DBA.WVFRB),
            VFRBS1: Number(DBA.VFRBS1),
            VFRBS2: Number(DBA.VFRBS2),
            WVFRBO: Number(DBA.WVFRBO),
            WVFRBM: Number(DBA.WVFRBM),
        },
    };
}

const BASE = {
    // required
    R: 1, // church tax on (any non-zero triggers BK logic)
    // typical statutory health
    PKV: 0,
    KVZ: Decimal(2.5), // 2.50%
    PVS: 0,
    PVZ: 0,
    PVA: Decimal(0),
    // typical public pension & unemployment insured
    KRV: 0,
    ALV: 0,
    // default class 1
    STKL: 1,
    // monthly payroll
    LZZ: 2,
};

const cases: Case[] = [
    {
        name: "A) Baseline monthly, class I, 3500€ gross (RE4)",
        inputs: {
            ...BASE,
            RE4: cents(3500), // 350000
        },
    },
    {
        name: "B) Same as A but no church tax (R=0)",
        inputs: {
            ...BASE,
            R: 0,
            RE4: cents(3500),
        },
    },
    {
        name: "C) Weekly payroll LZZ=3 with same weekly gross (approx 800€)",
        inputs: {
            ...BASE,
            LZZ: 3,
            RE4: cents(800),
        },
    },
    {
        name: "D) Steuerklasse III (splitting) monthly 3500€",
        inputs: {
            ...BASE,
            STKL: 3,
            RE4: cents(3500),
        },
    },
    {
        name: "E) Steuerklasse V monthly 3500€ (hits MST5_6 branch)",
        inputs: {
            ...BASE,
            STKL: 5,
            RE4: cents(3500),
        },
    },
    {
        name: "F) Faktorverfahren in class IV: af=1, f=0.850, 3500€",
        inputs: {
            ...BASE,
            STKL: 4,
            af: 1,
            f: 0.85,
            RE4: cents(3500),
        },
    },
    {
        name: "G) Private health insurance path PKV=1 with PKPV/PKPVAGZ monthly amounts (e.g. 400€/100€)",
        inputs: {
            ...BASE,
            PKV: 1,
            PKPV: cents(400),     // employee private base health+care monthly in cents
            PKPVAGZ: cents(100),  // employer subsidy monthly in cents
            RE4: cents(3500),
        },
    },
    {
        name: "H) Pflege Sachsen (PVS=1) + childless surcharge (PVZ=1)",
        inputs: {
            ...BASE,
            PVS: 1,
            PVZ: 1,
            RE4: cents(3500),
        },
    },
    {
        name: "I) Sonstige Bezüge: 3500€ monthly + one-time bonus SONSTB=5000€; requires JRE4/JVBEZ set",
        inputs: {
            ...BASE,
            RE4: cents(3500),
            // else branch in MSONST requires SONSTB != 0 (or MBV != 0)
            SONSTB: cents(5000), // 500000
            // required by spec note: JRE4/JVBEZ should be provided when SONSTB used
            // (use annualized baseline approximations)
            JRE4: cents(3500 * 12),
            JVBEZ: cents(0),
            VBS: cents(0),
        },
    },
];

for (const c of cases) {
    const out = computePAP(c.inputs);
    console.log("\n==", c.name);
    console.log(show(out));
}