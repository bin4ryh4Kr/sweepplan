import { expect, it } from 'vitest';
import { floorMeasurement } from './roomGeometry';
import { roomArea, type SurveyRoom } from './roomSurvey';

it('computes four AR floor corners in square feet and preserves polygon area', () => {
  const result = floorMeasurement({ source: 'arcore-floor-plane', points: [{ x: 0, z: 0 }, { x: 3, z: 0 }, { x: 3, z: 4 }, { x: 0, z: 4 }] });
  expect(result.areaSqft).toBeCloseTo(129.2, 1);
  expect(result.lengthFt).toBeCloseTo(9.8, 1);
  expect(roomArea({ ...result, id: 'r', name: '', kind: 'other', floor: '', condition: 0, observations: [] } as SurveyRoom)).toBe(result.areaSqft);
});

it('rejects crossed or implausible AR points', () => {
  expect(() => floorMeasurement({ source: 'arcore-floor-plane', points: [{ x: 0, z: 0 }, { x: 3, z: 4 }, { x: 3, z: 0 }, { x: 0, z: 4 }] })).toThrow(/cross/);
  expect(() => floorMeasurement({ source: 'arcore-floor-plane', points: [{ x: 0, z: 0 }] })).toThrow();
});
