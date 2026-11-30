// Example numbers for the automated tests only. The app itself starts empty.
import { DEFAULT_COM, DEFAULT_COSTS, DEFAULT_RES, type ComBid, type Costs, type ResBid } from './calc';
import { DEFAULT_RATES, type Rates } from './rates';

export const SAMPLE_COSTS: Costs = { ...DEFAULT_COSTS, wage: 17, burden: 15, mileRate: 0.7, supplies: 6, overhead: 12, profit: 20, restroomMin: 12, kitchenMin: 10, minimum: 65, round: 5, speedStd: 500, speedDeep: 250, speedMove: 200, minHours: 2 };
export const SAMPLE_RES: ResBid = { ...DEFAULT_RES, sqft: 1800, beds: 3, full: 2, half: 1, crew: 2, drive: 30, miles: 20, hours: 4 };
export const SAMPLE_COM: ComBid = { ...DEFAULT_COM, space: 1, sqft: 2400, visits: 3, restrooms: 2, kitchens: 1, drive: 30, miles: 20 };
export const SAMPLE_RATES = (): Rates => ({
  ...DEFAULT_RATES(),
  tiers: [[1000, 130, 225, 275], [1500, 160, 300, 400], [2000, 190, 375, 525], [2500, 225, 450, 650], [3000, 265, 525, 775]],
  bathFull: { standard: 35, deep: 60, move: 60 }, bathHalf: { standard: 20, deep: 30, move: 30 },
  hourly: 45, hourlyMin: 2, depositPct: 30, off: { weekly: 15, biweekly: 10, monthly: 5 }, rush: 20, sunday: 25, carpetMin: 150,
  addOns: { oven: 45, fridge: 40, cabinets: 50, baseboards: 40, walls: 35, pet: 35, garage: 60, porch: 40, windows: 8, blinds: 6, laundry: 30, carpet: 45, stairs: 40 },
});
