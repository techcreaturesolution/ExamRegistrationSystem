import assert from 'node:assert/strict';
import { test } from 'node:test';
import { ageOn, checkEligibility, feeFor } from '../src/services/eligibility.js';

const exam = { ageMin: 18, ageMax: 30, applyEnd: new Date('2026-12-31'), ageRelaxation: { SC: 5, female: 5, pwd: 10 }, fee: { GEN: 500, SC: 0 }, pwdFeeExempt: true, minQualification: 'HSC', minPercentage: 60 };
const base = { personal: { dob: new Date('1994-06-01'), category: 'GEN', gender: 'male' }, education: [{ level: 'SSC', percentage: 70 }, { level: 'HSC', percentage: 65 }] };

test('ageOn counts completed years', () => {
  assert.equal(ageOn('2000-12-31', '2026-12-30'), 25);
  assert.equal(ageOn('2000-12-31', '2026-12-31'), 26);
});

test('age relaxation stacks by category, gender and PwD', () => {
  assert.equal(checkEligibility(exam, base).eligible, false);
  assert.equal(checkEligibility(exam, { ...base, personal: { ...base.personal, category: 'SC' } }).eligible, true);
  assert.equal(checkEligibility(exam, { ...base, personal: { ...base.personal, gender: 'female' } }).maxAgeAllowed, 35);
});

test('qualification and minimum percentage', () => {
  const young = { ...base, personal: { ...base.personal, dob: new Date('2004-01-01') } };
  assert.equal(checkEligibility(exam, young).eligible, true);
  assert.equal(checkEligibility(exam, { ...young, education: [{ level: 'SSC', percentage: 90 }] }).eligible, false);
  assert.equal(checkEligibility(exam, { ...young, education: [{ level: 'HSC', percentage: 55 }] }).eligible, false);
});

test('fee by category with PwD exemption', () => {
  assert.equal(feeFor(exam, { category: 'GEN' }), 500);
  assert.equal(feeFor(exam, { category: 'GEN', isPwD: true }), 0);
  assert.equal(feeFor(exam, { category: 'SC' }), 0);
});

test('parseResponses keeps one answer per question in every layout', async () => {
  const { parseResponses } = await import('../src/services/results.js');
  assert.deepEqual(parseResponses('AB-D'), ['A', 'B', '-', 'D']);
  assert.deepEqual(parseResponses('A B - D'), ['A', 'B', '-', 'D']);
  assert.deepEqual(parseResponses('A,,C/D,D'), ['A', '', 'C/D', 'D']);
});
