// ===== src/naming.ts =====
//
// Map PAP variable names -> pretty TS names (must be valid identifiers).
// Used by generateTs({ pretty: true, naming: PAP_NAMES })
//
export const PAP_NAMES: Record<string, string> = {
    // ===== inputs (the API surface) =====
    LZZ: "payPeriod",           // 1=year,2=month,3=week,4=day
    STKL: "taxClass",           // 1..6
    ZKF: "childAllowance",      // number of child allowances (can be decimal)
    R: "religionCode",          // 0 none, else church-tax relevant

    RE4: "grossWageCents",      // laufender Arbeitslohn in Cent
    VBEZ: "pensionWageCents",   // Versorgungsbezüge in RE4 enthalten
    LZZFREIB: "allowanceCents", // Freibetrag for pay period (Cent)
    LZZHINZU: "addbackCents",   // Hinzurechnung for pay period (Cent)

    SONSTB: "oneTimePayCents",  // sonstige Bezüge in Cent
    STERBE: "deathBenefitCents",
    VBS: "oneTimePensionCents",
    SONSTENT: "oneTimeCompCents",

    JRE4: "annualGrossCents",       // required when SONSTB used
    JVBEZ: "annualPensionCents",
    JRE4ENT: "annualCompCents",
    JFREIB: "annualAllowanceCents",
    JHINZU: "annualAddbackCents",

    // factor method (Steuerklasse IV)
    af: "useFactorMethod",      // 0/1
    f: "taxFactor",             // e.g. 0.850

    // insurance flags / rates
    PKV: "isPrivateHealthInsured", // 0/1
    KVZ: "healthAddOnRatePct",     // e.g. 2.50 (%)

    PKPV: "privateHealthEmployeeMonthlyCents",
    PKPVAGZ: "privateHealthEmployerMonthlyCents",

    PVS: "isSaxonyCareRules",   // 0/1
    PVZ: "isChildlessCareSurcharge", // 0/1
    PVA: "careDiscountChildren",     // Decimal (0..4)

    KRV: "noPublicPensionInsurance", // 0/1 (per doc semantics)
    ALV: "noUnemploymentInsurance",  // 0/1

    // age / pension year stuff
    ALTER1: "isAgeReliefEligible",  // 0/1 (64+ at year start)
    AJAHR: "ageReliefYear",         // required when ALTER1=1

    VJAHR: "pensionStartYear",
    VBEZM: "pensionJan2005Cents",
    VBEZS: "pensionSpecialPayCents",
    ZMVB: "pensionMonthsPaid",      // only for yearly calc (LZZ=1)

    MBV: "nonTaxableEquityBenefitsCents",

    // ===== outputs (public return object keys) =====
    // STANDARD
    LSTLZZ: "wageTaxCents",
    SOLZLZZ: "solidaritySurchargeCents",
    BK: "churchTaxBaseCents",
    STS: "oneTimeWageTaxCents",
    SOLZS: "oneTimeSolidaritySurchargeCents",
    BKS: "oneTimeChurchTaxBaseCents",

    // DBA (Turkey treaty related)
    VFRB: "usedAllowanceCurrentCents",
    VFRBS1: "usedAllowanceAnnualCents",
    VFRBS2: "usedAllowanceOneTimeCents",
    WVFRB: "availableZveOverBasicAllowanceCurrentCents",
    WVFRBO: "availableZveOverBasicAllowanceAnnualCents",
    WVFRBM: "availableZveOverBasicAllowanceOneTimeCents",
};