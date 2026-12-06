"""Shared drug family matching utilities for allergy and PGx checks."""
from __future__ import annotations

import re

_DRUG_FAMILIES: list[set[str]] = [
    {"penicillin", "amoxicillin", "ampicillin", "flucloxacillin", "cloxacillin", "piperacillin", "oxacillin"},
    {"sulfa", "sulfamethoxazole", "trimethoprim-sulfamethoxazole", "cotrimoxazole", "sulfadiazine", "sulfasalazine"},
    {"ibuprofen", "naproxen", "celecoxib", "diclofenac", "indomethacin", "aspirin", "nsaid", "nsaids", "ketorolac", "meloxicam", "piroxicam"},
    {"cephalosporin", "cefalexin", "cefazolin", "ceftriaxone", "cefuroxime", "cefdinir", "cefadroxil"},
    {"codeine", "morphine", "oxycodone", "hydrocodone", "tramadol", "fentanyl", "opioid", "hydromorphone", "buprenorphine"},
    {"tetracycline", "doxycycline", "minocycline"},
    {"fluoroquinolone", "ciprofloxacin", "levofloxacin", "moxifloxacin", "norfloxacin", "ofloxacin"},
    {"macrolide", "azithromycin", "clarithromycin", "erythromycin"},
    {"benzodiazepine", "diazepam", "lorazepam", "alprazolam", "clonazepam", "midazolam", "temazepam"},
    {"statin", "atorvastatin", "simvastatin", "rosuvastatin", "pravastatin", "lovastatin", "fluvastatin", "pitavastatin"},
    {"ace inhibitor", "lisinopril", "enalapril", "ramipril", "captopril", "perindopril"},
    {"beta blocker", "metoprolol", "atenolol", "carvedilol", "bisoprolol", "propranolol", "labetalol"},
    {"calcium channel blocker", "amlodipine", "nifedipine", "verapamil", "diltiazem", "felodipine"},
    {"ssri", "fluoxetine", "sertraline", "paroxetine", "escitalopram", "citalopram", "fluvoxamine"},
    {"antiepileptic", "carbamazepine", "phenytoin", "valproate", "valproic acid", "lamotrigine", "phenobarbital"},
    {"thiopurine", "azathioprine", "mercaptopurine", "thioguanine"},
]


def same_family(drug_a: str, drug_b: str) -> bool:
    """Return True if drug_a and drug_b belong to the same therapeutic/structural family."""
    al, bl = drug_a.lower().strip(), drug_b.lower().strip()
    if al == bl:
        return True
    if al in bl or bl in al:
        return True
    for family in _DRUG_FAMILIES:
        a_match = any(al in m or m in al for m in family)
        b_match = any(bl in m or m in al for m in family)
        if a_match and b_match:
            return True
    return False


_ALLELE_RE = re.compile(r'\*\d+[A-Za-z]?')


def variants_overlap(patient_variant: str, rule_marker: str) -> bool:
    """True if any allele in patient_variant appears in rule_marker's high-risk allele list."""
    p_alleles = set(_ALLELE_RE.findall(patient_variant))
    r_alleles = set(_ALLELE_RE.findall(rule_marker))
    if not p_alleles:
        return True  # can't determine — assume worst case
    return bool(p_alleles & r_alleles)
