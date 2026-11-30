export type FloorPoint = { x: number; z: number };
export type ArMeasurement = { source: 'arcore-floor-plane'; points: FloorPoint[] };
const FT = 3.280839895;
const SQFT = FT * FT;
const round1 = (n: number) => Math.round(n * 10) / 10;
const cross = (a: FloorPoint, b: FloorPoint, c: FloorPoint) => (b.x - a.x) * (c.z - a.z) - (b.z - a.z) * (c.x - a.x);
const intersects = (a: FloorPoint, b: FloorPoint, c: FloorPoint, d: FloorPoint) => cross(a, b, c) * cross(a, b, d) < 0 && cross(c, d, a) * cross(c, d, b) < 0;
const distance = (a: FloorPoint, b: FloorPoint) => Math.hypot(a.x - b.x, a.z - b.z);

export function floorMeasurement(input: unknown) {
  const value = input as Partial<ArMeasurement> | null;
  const points = value?.points;
  if (value?.source !== 'arcore-floor-plane' || !Array.isArray(points) || points.length !== 4 || points.some(p => !p || !Number.isFinite(p.x) || !Number.isFinite(p.z) || Math.abs(p.x) > 1000 || Math.abs(p.z) > 1000)) {
    throw new Error('ARCore did not return four usable floor corners.');
  }
  if (intersects(points[0], points[1], points[2], points[3]) || intersects(points[1], points[2], points[3], points[0])) throw new Error('The floor corners cross. Scan the room again in order.');
  const sides = points.map((p, i) => distance(p, points[(i + 1) % 4]));
  if (sides.some(n => n < 0.3)) throw new Error('Two floor corners are too close together.');
  const areaMeters = Math.abs(points.reduce((sum, p, i) => sum + p.x * points[(i + 1) % 4].z - points[(i + 1) % 4].x * p.z, 0)) / 2;
  if (areaMeters < 0.5 || areaMeters > 500) throw new Error('The measured area is outside the supported room size. Scan again.');
  return {
    lengthFt: round1((sides[0] + sides[2]) / 2 * FT),
    widthFt: round1((sides[1] + sides[3]) / 2 * FT),
    areaSqft: round1(areaMeters * SQFT),
    measurementSource: 'arcore-floor-plane' as const,
  };
}
