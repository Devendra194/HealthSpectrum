// Connected fictional prescription/alert reducer regression; no APIs or database access.
import { describe, it, expect } from 'vitest';
import { createSampleState, sampleReducer } from './sampleReducer';
import type { PrescriptionDraft } from './clinicalSamples';

const now = '2026-02-23T12:00:00Z';
const draft = (patient = 'sample-patient-01', medication = 'Clopidogrel'): PrescriptionDraft => ({
  patient_id: patient, medication_name: medication, dosage: 'TEST_dosage', instructions: 'TEST_instructions',
  notes: 'TEST_notes', start_date: '2026-02-23', end_date: '2026-02-24', refills_allowed: 2,
});
describe('connected synthetic examples', () => {
  it('has isolated default counts and unique records', () => {
    const s = createSampleState();
    expect(s.prescriptions).toHaveLength(12);
    expect(s.prescriptions.filter(r => r.status === 'active')).toHaveLength(10);
    expect(s.alerts).toHaveLength(10);
    expect(s.alerts.filter(a => a.alert_type === 'pgx_gene_drug')).toHaveLength(8);
    expect(new Set(s.alerts.map(a => a.id)).size).toBe(10);
  });
  it('retains all form fields and normalizes exact pair without duplicating alerts', () => {
    const s = sampleReducer(createSampleState(), { type: 'add', draft: draft(undefined, '  cLoPiDoGrEl  '), now });
    expect(s.prescriptions[0]).toMatchObject({ instructions: 'TEST_instructions', notes: 'TEST_notes', dosage: 'TEST_dosage', refills_allowed: 2, refills_remaining: 2, end_date: '2026-02-24', medication_name: 'cLoPiDoGrEl' });
    expect(s.alerts).toHaveLength(10);
    expect(s.alerts[0].status).toBe('active');
  });
  it('duplicate active pair retains reviewed note until the last active prescription ends', () => {
    let s = sampleReducer(createSampleState(), { type: 'review', id: 'sample-pgx-01', action: 'review', notes: '  TEST_review  ', now });
    s = sampleReducer(s, { type: 'add', draft: draft(), now });
    expect(s.alerts[0]).toMatchObject({ status: 'reviewed', review_notes: 'TEST_review' });
    s = sampleReducer(s, { type: 'status', id: 'sample-rx-1', status: 'completed' });
    expect(s.alerts[0].status).toBe('reviewed');
    s = sampleReducer(s, { type: 'status', id: 'sample-rx-13', status: 'cancelled' });
    expect(s.alerts[0]).toMatchObject({ status: 'resolved', review_notes: 'TEST_review' });
    s = sampleReducer(s, { type: 'add', draft: draft(undefined, ' CLOPIDOGREL '), now });
    expect(s.alerts).toHaveLength(10);
    expect(s.alerts[0]).toMatchObject({ status: 'active', review_notes: null, reviewed_at: null, reviewed_by_name: null });
  });
  it('preserves dismissal while duplicate prescription remains active', () => {
    let s = sampleReducer(createSampleState(), { type: 'review', id: 'sample-pgx-02', action: 'dismiss', notes: 'TEST_dismiss', now });
    s = sampleReducer(s, { type: 'add', draft: draft('sample-patient-02', 'Simvastatin'), now });
    expect(s.alerts[1]).toMatchObject({ status: 'dismissed', review_notes: 'TEST_dismiss' });
  });
  it('unknown medication and wrong patient do not invent alerts', () => {
    let s = sampleReducer(createSampleState(), { type: 'add', draft: draft(undefined, 'TEST_unknown'), now });
    s = sampleReducer(s, { type: 'add', draft: draft('sample-patient-02', 'Clopidogrel'), now });
    expect(s.alerts).toEqual(createSampleState().alerts.map(a => ({ ...a, created_at: s.alerts.find(b => b.id === a.id)!.created_at })));
    expect(s.alerts).toHaveLength(10);
  });
  it('allergy status only affects the matching alert', () => {
    const original = createSampleState();
    const s = sampleReducer(original, { type: 'status', id: 'sample-rx-9', status: 'cancelled' });
    expect(s.alerts.find(a => a.id === 'sample-allergy-1')!.status).toBe('resolved');
    expect(s.alerts.filter(a => a.id !== 'sample-allergy-1')).toEqual(original.alerts.filter(a => a.id !== 'sample-allergy-1'));
  });
  it('reset removes added records and notes repeatedly without stale references', () => {
    let s = sampleReducer(createSampleState(), { type: 'review', id: 'sample-pgx-01', action: 'review', notes: 'TEST_note', now });
    s = sampleReducer(s, { type: 'add', draft: draft(), now });
    for (let i = 1; i <= 3; i++) {
      s = sampleReducer(s, { type: 'reset' });
      expect(s.version).toBe(i);
      expect(s.prescriptions).toHaveLength(12);
      expect(s.alerts.filter(a => a.status === 'active' && a.review_notes === null)).toHaveLength(10);
    }
  });
});