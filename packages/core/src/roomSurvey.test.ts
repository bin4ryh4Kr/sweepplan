import { describe, expect, it } from 'vitest';
import { DEFAULT_COM, DEFAULT_RES } from './calc';
import { applyCommercialSurvey, applyResidentialSurvey, normalizeRoomGuess, surveyArea } from './roomSurvey';
import { newSurveyRoom } from './vision';

describe('reviewed room surveys', () => {
  it('ignores AI supplied measurements and unrecognized values', () => {
    const guess = normalizeRoomGuess({ name: 'Kitchen', kind: 'kitchen', floor: 'marble', condition: 999, observations: ['Counters', 42], lengthFt: 100, widthFt: 100 });
    expect(guess).toEqual({ name: 'Kitchen', kind: 'kitchen', floor: '', condition: 0, observations: ['Counters'] });
    expect(newSurveyRoom(guess).areaSqft).toBe(0);
  });
  it('only applies complete measured surveys to quote area', () => {
    const room = { ...newSurveyRoom(), kind: 'bedroom' as const, lengthFt: 10, widthFt: 12 };
    expect(surveyArea([room])).toBe(120);
    expect(applyResidentialSurvey({ ...DEFAULT_RES, sqft: 900 }, [room], false).sqft).toBeUndefined();
    expect(applyResidentialSurvey(DEFAULT_RES, [room], true)).toMatchObject({ sqft: 120, beds: 1 });
    expect(applyCommercialSurvey(DEFAULT_COM, [room], true).rooms).toEqual([{ name: 'New room', sqft: 120, floor: '' }]);
  });
});

it('gives a scanned commercial site its area, so the cost model can price it', () => {
  const room = { ...newSurveyRoom(), name: 'Lobby', lengthFt: 20, widthFt: 15 };
  const site = applyCommercialSurvey(DEFAULT_COM, [room, { ...room, id: 'b', lengthFt: 12, widthFt: 10 }], true);
  expect(site.sqft).toBe(420);
});
