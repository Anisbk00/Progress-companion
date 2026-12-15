import test from 'node:test';
import assert from 'node:assert/strict';
import { displayWeight, weightKg, profileFields, profileDate } from '../src/lib/profile-values.ts';

const empty = { heightCm: null, targetWeightKg: null, biologicalSex: null,
  birthDate: null, currentWeight: null, weightUnit: 'kg' };

test('empty optional fields and unchanged weight are omitted from JSON', () => {
  assert.deepEqual(JSON.parse(JSON.stringify(profileFields(empty))), {});
});

test('date-only birthdays survive negative UTC offsets', () => {
  process.env.TZ = 'America/Los_Angeles';
  assert.equal(profileDate(new Date('2000-02-29')), '2000-02-29');
  assert.equal(profileDate('2000-02-29'), '2000-02-29');
});

test('pound entries are saved in kg and target weights stay in kg', () => {
  const values = profileFields({...empty, currentWeight: 165, weightUnit: 'lbs', targetWeightKg: 70});
  assert.equal(values.currentWeight, 74.8427);
  assert.equal(values.weightUnit, 'kg');
  assert.equal(values.targetWeightKg, 70);
  assert.equal(displayWeight(weightKg(165, 'lb'), 'lbs'), '165');
});
