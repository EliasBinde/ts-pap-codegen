// ===== test-cases.pretty.ts =====
//
// Uses the *pretty naming* version of the generated PAP module.
//
// IMPORTANT:
// - This assumes you generated pap.ts with opts.pretty=true and your naming map.
// - The exported types/names will now be pretty (e.g. PapInputs has grossWageCents, payPeriod, taxClass, ...)

import {
    computePAP,
    Decimal,
    type PapInputs,
    type PapOutputs,
} from "./output/Lohnsteuer2026.ts";

const cents = (eur: number) => Decimal(Math.round(eur * 100));

const asNumber = (d: any) => Number(d);

function show(out: PapOutputs) {
    return {
        STANDARD: {
            wageTaxCents: asNumber(out.STANDARD.wageTaxCents),
            solidaritySurchargeCents: asNumber(out.STANDARD.solidaritySurchargeCents),
            churchTaxBaseCents: asNumber(out.STANDARD.churchTaxBaseCents),

            oneTimeWageTaxCents: asNumber(out.STANDARD.oneTimeWageTaxCents),
            oneTimeSolidaritySurchargeCents: asNumber(out.STANDARD.oneTimeSolidaritySurchargeCents),
            oneTimeChurchTaxBaseCents: asNumber(out.STANDARD.oneTimeChurchTaxBaseCents),
        },
        DBA: {
            usedAllowanceCurrentCents: asNumber(out.DBA.usedAllowanceCurrentCents),
            usedAllowanceAnnualCents: asNumber(out.DBA.usedAllowanceAnnualCents),
            usedAllowanceOneTimeCents: asNumber(out.DBA.usedAllowanceOneTimeCents),

            availableZveOverBasicAllowanceCurrentCents: asNumber(out.DBA.availableZveOverBasicAllowanceCurrentCents),
            availableZveOverBasicAllowanceAnnualCents: asNumber(out.DBA.availableZveOverBasicAllowanceAnnualCents),
            availableZveOverBasicAllowanceOneTimeCents: asNumber(out.DBA.availableZveOverBasicAllowanceOneTimeCents),
        },
    };
}

type Case = {
    name: string;
    inputs: Partial<PapInputs>;
};

// A sane default setup (monthly, class I, statutory insurance)
const BASE: Partial<PapInputs> = {
    payPeriod: 2,        // 2 = month
    taxClass: 1,         // 1 = I
    religionCode: 1,     // any non-zero triggers church-tax base calc

    // statutory health path
    isPrivateHealthInsured: 0,
    healthAddOnRatePct: Decimal(2.5), // 2.50%
    isSaxonyCareRules: 0,
    isChildlessCareSurcharge: 0,
    careDiscountChildren: Decimal(0),

    // insured in public pension + unemployment
    noPublicPensionInsurance: 0,
    noUnemploymentInsurance: 0,

    // common optional defaults
    childAllowance: Decimal(0),
};

const cases: Case[] = [
    {
        name: "A) Baseline: monthly, tax class I, 3500€ gross",
        inputs: {
            ...BASE,
            grossWageCents: cents(3500),
        },
    },
    {
        name: "B) No church tax: same as A but religionCode=0",
        inputs: {
            ...BASE,
            religionCode: 0,
            grossWageCents: cents(3500),
        },
    },
    {
        name: "C) Weekly payroll: 800€ gross/week (payPeriod=3)",
        inputs: {
            ...BASE,
            payPeriod: 3, // week
            grossWageCents: cents(800),
        },
    },
    {
        name: "D) Tax class III (splitting): monthly 3500€ gross",
        inputs: {
            ...BASE,
            taxClass: 3,
            grossWageCents: cents(3500),
        },
    },
    {
        name: "E) Tax class V: monthly 3500€ gross (MST5_6 branch)",
        inputs: {
            ...BASE,
            taxClass: 5,
            grossWageCents: cents(3500),
        },
    },
    {
        name: "F) Factor method (class IV): useFactorMethod=1, taxFactor=0.850",
        inputs: {
            ...BASE,
            taxClass: 4,
            useFactorMethod: 1,
            taxFactor: 0.85,
            grossWageCents: cents(3500),
        },
    },
    {
        name: "G) Private health insurance path: PKV with monthly employee/employer amounts",
        inputs: {
            ...BASE,
            isPrivateHealthInsured: 1,
            privateHealthEmployeeMonthlyCents: cents(400),
            privateHealthEmployerMonthlyCents: cents(100),
            grossWageCents: cents(3500),
        },
    },
    {
        name: "H) Care insurance: Saxony rules + childless surcharge",
        inputs: {
            ...BASE,
            isSaxonyCareRules: 1,
            isChildlessCareSurcharge: 1,
            grossWageCents: cents(3500),
        },
    },
    {
        name: "I) One-time pay: monthly 3500€ + 5000€ bonus (needs annualGross*)",
        inputs: {
            ...BASE,
            grossWageCents: cents(3500),

            oneTimePayCents: cents(5000),

            // required for one-time pay logic (spec note)
            annualGrossCents: cents(3500 * 12),
            annualPensionCents: cents(0),
            oneTimePensionCents: cents(0),
        },
    },
];

for (const c of cases) {
    const out = computePAP(c.inputs);
    console.log("\n==", c.name);
    console.log(show(out));
}