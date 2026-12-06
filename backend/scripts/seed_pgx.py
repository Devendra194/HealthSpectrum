"""Seed the pgx_rules table from the CPIC/PharmGKB 100 Gene-Drug Interaction Matrix.

Usage:
    python backend/scripts/seed_pgx.py

Safe to re-run: skips if pgx_rules already has rows.
"""
import sys, os
sys.path.insert(0, os.path.join(os.path.dirname(__file__), ".."))

import asyncio, uuid
from sqlalchemy import text, select
from core.database import SessionLocal
from models.clinical import PgxRule

# ---------------------------------------------------------------------------
# 100 records extracted from the Clinical Reference Standard PDF
# Fields: (pair_number, gene, medication, high_risk_marker, clinical_impact, alert_action)
# ---------------------------------------------------------------------------
_RAW = [
    # Section 1 – Cardiovascular, Antithrombotic & Pain
    (1, "CYP2C19", "Clopidogrel", "*2/*2, *2/*3, *3/*3", "Prodrug bioactivation failure; acute stent thrombosis risk", "AVOID / SWITCH"),
    (2, "CYP2C9", "Warfarin", "*2/*2, *3/*3", "Severely reduced S-warfarin clearance; major bleeding risk", "REDUCE 50-80%"),
    (3, "VKORC1", "Warfarin", "-1639 G>A (A/A)", "High receptor pharmacodynamic sensitivity; excessive anticoagulation", "REDUCE 50%"),
    (4, "SLCO1B1", "Simvastatin", "521T>C (*5/*5)", "Hepatic uptake defect; high statin plasma levels, rhabdomyolysis", "AVOID / SWITCH"),
    (5, "SLCO1B1", "Atorvastatin", "521T>C (*5 heterozygous)", "Elevated systemic exposure; toxic rhabdomyolysis risk", "DOSE CAP 20MG"),
    (6, "CYP2D6", "Codeine", "*1/*1xN (Ultrarapid)", "Ultra-rapid morphine conversion; fatal respiratory arrest", "CONTRAINDICATED"),
    (7, "CYP2D6", "Codeine", "*4/*4, *5/*5 (Poor)", "Absence of morphine bioactivation; total analgesic failure", "INEFFICACY"),
    (8, "CYP2D6", "Tramadol", "*1/*1xN (Ultrarapid)", "High O-desmethyltramadol exposure; toxicity and seizures", "CONTRAINDICATED"),
    (9, "CYP2D6", "Tramadol", "*4/*4, *5/*5 (Poor)", "Failure to synthesize active opioid; uncontrolled pain", "INEFFICACY"),
    (10, "CYP2D6", "Hydrocodone", "*4/*4, *5/*5 (Poor)", "Reduced hydromorphone conversion; diminished analgesia", "ALT ANALGESIC"),
    (11, "CYP2D6", "Oxycodone", "*1/*1xN (Ultrarapid)", "Accelerated oxymorphone generation; respiratory depression risk", "DOSE REDUCE"),
    (12, "CYP2C9", "Celecoxib", "*3/*3 (Poor)", "Impaired clearance; markedly elevated NSAID plasma levels", "REDUCE 50%"),
    (13, "CYP2C9", "Ibuprofen", "*2/*3, *3/*3 (Poor)", "Profound clearance deficit; acute GI bleeding and renal risk", "REDUCE 50%"),
    (14, "CYP2C9", "Meloxicam", "*3/*3 (Poor)", "Delayed excretion; extended NSAID GI and cardiovascular toxicity", "REDUCE 50%"),
    (15, "CYP2C9", "Flurbiprofen", "*3/*3 (Poor)", "Accumulation; severe platelet dysfunction and bleeding", "REDUCE 50%"),
    (16, "CYP2C9", "Piroxicam", "*3/*3 (Poor)", "Markedly prolonged half-life; acute systemic NSAID toxicity", "AVOID DRUG"),
    (17, "CYP2C19", "Ticagrelor", "*17/*17 (Ultrarapid)", "Altered metabolic degradation; minor kinetic effect but monitor", "MONITOR BLEED"),
    (18, "CYP2C19", "Prasugrel", "*2/*2 (Poor)", "Minimal CYP2C19 reliance; effective bypass antiplatelet", "PREFERRED ALT"),
    (19, "CYP2D6", "Metoprolol", "*4/*4 (Poor)", "5-fold AUC increase; symptomatic bradycardia and hypotension", "REDUCE 50%"),
    (20, "CYP2D6", "Carvedilol", "*4/*4 (Poor)", "Elevated S-enantiomer; heightened hypotension and bradycardia", "MONITOR BP/HR"),
    # Section 2 – Psychiatric & CNS
    (21, "CYP2D6", "Amitriptyline", "*4/*4, *5/*5 (Poor)", "Elevated tricyclic levels; cardiac arrhythmia and QTc prolongation", "AVOID / SWITCH"),
    (22, "CYP2D6", "Amitriptyline", "*1/*1xN (Ultrarapid)", "Subtherapeutic systemic concentration; treatment failure", "INEFFICACY"),
    (23, "CYP2C19", "Amitriptyline", "*2/*2, *3/*3 (Poor)", "Failure to demethylate into nortriptyline; drug accumulation", "REDUCE 50%"),
    (24, "CYP2D6", "Nortriptyline", "*4/*4 (Poor)", "Severe anticholinergic crisis, confusion and urinary retention", "REDUCE 50%"),
    (25, "CYP2C19", "Citalopram", "*2/*2, *3/*3 (Poor)", "Dose-dependent QT prolongation and torsades de pointes risk", "MAX 20MG/DAY"),
    (26, "CYP2C19", "Citalopram", "*17/*17 (Ultrarapid)", "Ultra-rapid clearance; treatment-resistant depression", "ALT SSRI"),
    (27, "CYP2C19", "Escitalopram", "*2/*2, *3/*3 (Poor)", "Elevated serum exposure; ventricular arrhythmia risk", "MAX 10MG/DAY"),
    (28, "CYP2C19", "Escitalopram", "*17/*17 (Ultrarapid)", "Rapid catabolism; failure to achieve therapeutic effect", "ALT SSRI"),
    (29, "CYP2C19", "Sertraline", "*2/*2 (Poor)", "Elevated drug levels; heightened nausea and serotonergic effects", "REDUCE 50%"),
    (30, "CYP2D6", "Paroxetine", "*4/*4, *5/*5 (Poor)", "Severe drug accumulation; serotonin syndrome risk", "REDUCE 50%"),
    (31, "CYP2D6", "Paroxetine", "*1/*1xN (Ultrarapid)", "Inadequate steady-state levels; anxiety and depression relapse", "ALT SSRI"),
    (32, "CYP2D6", "Fluoxetine", "*4/*4 (Poor)", "Extremely long norfluoxetine half-life; nausea and drug interactions", "LOWER DOSE"),
    (33, "CYP2D6", "Venlafaxine", "*4/*4, *5/*5 (Poor)", "Impaired O-desmethylvenlafaxine conversion; CNS toxicity", "ALT SNRI"),
    (34, "CYP2D6", "Atomoxetine", "*4/*4, *5/*5 (Poor)", "10-fold AUC surge; severe tremor, hypertension and cardiac risk", "REDUCE 50%"),
    (35, "CYP2D6", "Aripiprazole", "*4/*4 (Poor)", "Impaired clearance; severe extrapyramidal side effects", "REDUCE 50%"),
    (36, "CYP2D6", "Risperidone", "*4/*4 (Poor)", "Accumulation of parent risperidone; hyperprolactinaemia", "REDUCE 33%"),
    (37, "CYP2D6", "Haloperidol", "*4/*4 (Poor)", "Elevated haloperidol levels; Parkinsonism and tardive dyskinesia", "REDUCE 50%"),
    (38, "CYP2D6", "Vortioxetine", "*4/*4 (Poor)", "Doubled systemic drug exposure; adverse effect burden", "MAX 10MG/DAY"),
    (39, "CYP2C19", "Clobazam", "*2/*2 (Poor)", "5-fold N-desmethylclobazam accumulation; sedation and respiratory depression", "REDUCE 50%"),
    (40, "CYP2C19", "Diazepam", "*2/*2 (Poor)", "Prolonged terminal half-life; protracted sedation and respiratory risk", "REDUCE DOSE"),
    # Section 3 – Oncology, Chemotherapy & Immunosuppression
    (41, "DPYD", "Fluorouracil (5-FU)", "*2A, *13, c.2846A>T", "Defective DPD clearance; fatal neutropenia and GI toxicity", "REDUCE 50% / AVOID"),
    (42, "DPYD", "Capecitabine", "*2A, *13, c.2846A>T", "Cytotoxic accumulation; life-threatening haematological toxicity", "REDUCE 50% / AVOID"),
    (43, "DPYD", "Tegafur", "*2A (Poor)", "Profound metabolic clearance blockade; fatal systemic fluorouracil toxicity", "CONTRAINDICATED"),
    (44, "TPMT", "Azathioprine", "*2, *3A, *3C (Poor)", "6-TGN myelosuppressive build-up; fatal bone marrow aplasia", "REDUCE 90% / AVOID"),
    (45, "TPMT", "Mercaptopurine", "*2, *3A, *3C (Poor)", "Lethal haematopoietic toxicity without enzyme inactivation", "REDUCE 90% / AVOID"),
    (46, "TPMT", "Thioguanine", "*2, *3C (Poor)", "Direct conversion to cytotoxic thioguanine nucleotides; severe myelotoxicity", "REDUCE 90% / AVOID"),
    (47, "NUDT15", "Azathioprine", "*3/*3 (c.415C>T)", "Failure to degrade cytotoxic dGTP metabolites; pancytopenia", "REDUCE 90% / AVOID"),
    (48, "NUDT15", "Mercaptopurine", "*3/*3 (c.415C>T)", "Profound paediatric ALL myelosuppression; treatment-limiting toxicity", "REDUCE 90% / AVOID"),
    (49, "NUDT15", "Thioguanine", "*3/*3 (Poor)", "Severe early-onset pancytopenia; high mortality without dose reduction", "REDUCE 90% / AVOID"),
    (50, "UGT1A1", "Irinotecan", "*28/*28 (TA7/TA7)", "Impaired SN-38 glucuronidation; severe diarrhoea and neutropenia", "REDUCE 30%"),
    (51, "UGT1A1", "Belinostat", "*28/*28 (Poor)", "Reduced elimination; severe dose-limiting haematological toxicity", "REDUCE DOSE"),
    (52, "CYP2D6", "Tamoxifen", "*4/*4, *5/*5 (Poor)", "Failure to convert prodrug to endoxifen; reduced efficacy in breast cancer", "SWITCH AROMATASE"),
    (53, "CYP3A5", "Tacrolimus", "*3/*3 (Non-expressor)", "Standard metabolism; typical therapeutic drug levels expected", "STANDARD DOSE"),
    (54, "CYP3A5", "Tacrolimus", "*1/*1, *1/*3 (Expresser)", "Rapid drug clearance; graft organ rejection risk at standard doses", "INCREASE 1.5-2X"),
    (55, "G6PD", "Rasburicase", "A-, Mediterranean", "Rapid glutathione depletion; acute fatal haemolytic anaemia", "CONTRAINDICATED"),
    (56, "CYP2B6", "Cyclophosphamide", "*6/*6 (Poor)", "Reduced 4-hydroxycyclophosphamide formation; compromised efficacy", "MONITOR TITRE"),
    (57, "CYP2C19", "Cyclophosphamide", "*2/*2 (Poor)", "Reduced bioactivation kinetics; delayed cytotoxic effect", "ADJUST DOSE"),
    (58, "CYP2B6", "Ifosfamide", "*6/*6 (Poor)", "Altered chloroacetaldehyde production; CNS neurotoxicity", "MONITOR CNS"),
    (59, "SLCO1B1", "Methotrexate", "521T>C (*5)", "Renal/hepatic clearance block; severe mucositis and myelosuppression", "ENHANCE LEUCOVOR"),
    (60, "MTHFR", "Methotrexate", "C677T (Homozygous)", "Altered folate pool kinetics; elevated methotrexate toxicity", "MONITOR FOLATE"),
    # Section 4 – Immune Hypersensitivities & Infectious Disease
    (61, "HLA-B", "Abacavir", "*57:01 Positive", "MHC Class I presentation; fatal systemic hypersensitivity reaction", "CONTRAINDICATED"),
    (62, "HLA-B", "Allopurinol", "*58:01 Positive", "Severe cutaneous adverse reactions (SCAR); SJS/TEN", "CONTRAINDICATED"),
    (63, "HLA-B", "Carbamazepine", "*15:02 Positive", "Massive epidermal necrolysis (SJS/TEN); life-threatening skin reaction", "CONTRAINDICATED"),
    (64, "HLA-A", "Carbamazepine", "*31:01 Positive", "DRESS syndrome, systemic eosinophilia and organ failure", "AVOID / SWITCH"),
    (65, "HLA-B", "Oxcarbazepine", "*15:02 Positive", "Cross-reactive antigen presentation; severe cutaneous reactions", "CONTRAINDICATED"),
    (66, "HLA-B", "Phenytoin", "*15:02 Positive", "Cross-reactive SJS/TEN induction in HLA-B*15:02 carriers", "CONTRAINDICATED"),
    (67, "CYP2C9", "Phenytoin", "*2/*2, *3/*3 (Poor)", "Non-linear saturation clearance; cerebellar ataxia and nystagmus", "REDUCE 50%"),
    (68, "HLA-B", "Lamotrigine", "*15:02 Positive", "Heightened immune risk of severe cutaneous adverse reactions", "USE ALTERNATIVE"),
    (69, "HLA-B", "Dapsone", "*13:01 Positive", "Dapsone hypersensitivity syndrome (DHS); fever, rash, hepatitis", "CONTRAINDICATED"),
    (70, "G6PD", "Dapsone", "Deficient Class I-III", "Erythrocyte oxidative haemolysis and severe methaemoglobinaemia", "CONTRAINDICATED"),
    (71, "G6PD", "Primaquine", "Deficient Variants", "Severe haemolytic anaemia; lysis of glucose-6-phosphate deficient RBCs", "CONTRAINDICATED"),
    (72, "G6PD", "Tafenoquine", "Deficient Variants", "Massive acute intravascular haemolysis; life-threatening anaemia", "CONTRAINDICATED"),
    (73, "G6PD", "Nitrofurantoin", "Deficient Variants", "Superoxide radical stress; erythrocyte haemolysis and anaemia", "ALT ANTIBIOTIC"),
    (74, "G6PD", "Sulfamethoxazole", "Deficient Variants", "Severe sulfonamide-induced oxidant haemolysis", "ALT ANTIBIOTIC"),
    (75, "CYP2B6", "Efavirenz", "*6/*6, *18/*18", "3-fold plasma accumulation; severe psychiatric and CNS toxicity", "REDUCE TO 400MG"),
    (76, "CYP2B6", "Efavirenz", "*1/*1 (Normal)", "Standard therapeutic degradation and expected drug levels", "STANDARD 600MG"),
    (77, "CYP2C19", "Voriconazole", "*2/*2, *3/*3 (Poor)", "Elevated triazole levels; severe visual hallucinations and hepatotoxicity", "REDUCE 50%"),
    (78, "CYP2C19", "Voriconazole", "*17/*17 (Ultrarapid)", "Subtherapeutic trough levels; fatal invasive fungal infection", "AVOID / SWITCH"),
    (79, "MT-RNR1", "Gentamicin", "m.1555A>G (Mitochondrial)", "Irreversible permanent bilateral aminoglycoside-induced deafness", "CONTRAINDICATED"),
    (80, "MT-RNR1", "Tobramycin", "m.1555A>G / m.1494C>T", "Permanent sensory neural hearing loss; mitochondrial toxicity", "CONTRAINDICATED"),
    # Section 5 – Anesthesia, GI, Endocrine & Rare
    (81, "RYR1", "Halothane / Isoflurane", "Point mutations (exon 44, 45)", "Uncontrolled sarcoplasmic Ca2+ release; malignant hyperthermia", "CONTRAINDICATED"),
    (82, "RYR1", "Succinylcholine", "C1840T mutation", "Severe hyperthermic muscular rigidity, life-threatening crisis", "CONTRAINDICATED"),
    (83, "CACNA1S", "Sevoflurane", "R174W (Cav1.1 pore)", "Receptor channelopathy; malignant hyperthermia cascade", "CONTRAINDICATED"),
    (84, "CACNA1S", "Succinylcholine", "Missense alleles", "Triggering of massive calcium shift and malignant hyperthermia", "CONTRAINDICATED"),
    (85, "BCHE", "Succinylcholine", "Atypical / Kalow variant", "Pseudocholinesterase deficiency; hours of apnoea post-induction", "AVOID / VENTILATE"),
    (86, "BCHE", "Mivacurium", "Silent/Fluoride alleles", "Failure of neuromuscular blockade clearance; prolonged paralysis", "AVOID / VENTILATE"),
    (87, "CYP2C19", "Omeprazole", "*17/*17 (Ultrarapid)", "Rapid proton pump inhibitor degradation; inadequate acid suppression", "DOUBLE DOSE"),
    (88, "CYP2C19", "Omeprazole", "*2/*2 (Poor)", "Prolonged acid suppression; hypomagnesaemia and drug interactions", "STANDARD/REDUCE"),
    (89, "CYP2C19", "Pantoprazole", "*17/*17 (Ultrarapid)", "Subtherapeutic gastric pH elevation; recurrent GERD symptoms", "INCREASE 2X"),
    (90, "CYP2C19", "Lansoprazole", "*17/*17 (Ultrarapid)", "High clearance rate; failure of gastroeosophageal healing", "INCREASE 2X"),
    (91, "CYP2C19", "Dexlansoprazole", "*2/*2 (Poor)", "Significant drug accumulation; elevated adverse effect profile", "REDUCE DOSE"),
    (92, "CYP2C9", "Glipizide", "*3/*3 (Poor)", "Diminished sulfonylurea clearance; prolonged hypoglycaemia", "REDUCE 50%"),
    (93, "CYP2C9", "Glimepiride", "*3/*3 (Poor)", "High circulating glimepiride; profound hypoglycaemia risk", "REDUCE 50%"),
    (94, "CYP2C9", "Tolbutamide", "*2/*3, *3/*3 (Poor)", "Delayed beta-cell agonist clearance; prolonged hypoglycaemia", "REDUCE 50%"),
    (95, "CYP2C8", "Repaglinide", "*3/*3 (Increased)", "Enhanced metabolism; lack of postprandial glucose control", "ADJUST DOSE"),
    (96, "CYP2C8", "Paclitaxel", "*3/*3 (Increased)", "Altered clearance; risk of peripheral neuropathy and myelosuppression", "MONITOR NEURO"),
    (97, "CYP3A4", "Tacrolimus", "*22 carrier", "Decreased CYP3A4 expression; reduced tacrolimus metabolism", "REDUCE 30%"),
    (98, "ABCB1", "Digoxin", "c.3435C>T (MDR1)", "Altered P-glycoprotein efflux pump; digoxin toxicity risk", "MONITOR SERUM"),
    (99, "IFNL3", "Peginterferon alfa-2a", "rs12979860 (C/T or T/T)", "Poor viral clearance; lowered sustained virological response", "SWITCH TO DAA"),
    (100, "CFTR", "Ivacaftor", "G551D / Gating variants", "Cystic fibrosis channel gating defect; targeted therapy indicated", "INDICATED (BENEFIT)"),
]


def _risk(action: str) -> str:
    a = action.upper()
    if "CONTRAINDICATED" in a:
        return "contraindicated"
    if any(x in a for x in ("AVOID", "SWITCH AROMATASE", "SWITCH TO DAA", "VENTILATE")):
        return "high"
    if any(x in a for x in ("REDUCE 90", "REDUCE 50-80")):
        return "high"
    if any(x in a for x in ("REDUCE", "DOSE CAP", "MAX ", "LOWER", "INEFFICACY", "ALT ")):
        return "moderate"
    if any(x in a for x in ("MONITOR", "PREFERRED", "ENHANCE", "DOUBLE", "INCREASE")):
        return "low"
    return "informational"


async def main() -> None:
    async with SessionLocal() as db:
        existing = await db.scalar(
            __import__("sqlalchemy", fromlist=["select"]).select(
                __import__("sqlalchemy", fromlist=["func"]).func.count()
            ).select_from(PgxRule)
        )
        if existing and existing > 0:
            print(f"pgx_rules already has {existing} rows — skipping seed.")
            return
        rules = [
            PgxRule(
                id=uuid.uuid4(),
                pair_number=num,
                gene=gene,
                medication=drug,
                high_risk_marker=marker,
                clinical_impact=impact,
                alert_action=action,
                risk_level=_risk(action),
                source="CPIC/PharmGKB",
                is_verified=True,
            )
            for num, gene, drug, marker, impact, action in _RAW
        ]
        db.add_all(rules)
        await db.commit()
        print(f"Seeded {len(rules)} PGx rules.")


if __name__ == "__main__":
    asyncio.run(main())
