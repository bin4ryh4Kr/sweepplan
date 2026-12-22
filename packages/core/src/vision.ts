import { normalizeRoomGuess, type SurveyRoom } from "./roomSurvey";
import { routeAi, type AiProvider } from "./aiRouter";
import { buildRequest } from "./aiRequests";

export async function analyzeRoomPhotos(providers: AiProvider[], images: string[], notes: string): Promise<ReturnType<typeof normalizeRoomGuess>> {
  const guess = normalizeRoomGuess(await routeAi(buildRequest({ task: 'room', notes, images }), providers));
  if (/^not a room\b/i.test(guess.name)) throw new Error('The AI could not see a room in that photo. Step back, turn on the lights and try again.');
  return guess;
}

export function newSurveyRoom(
  guess?: ReturnType<typeof normalizeRoomGuess>,
): SurveyRoom {
  return {
    id: crypto.randomUUID(),
    name: guess?.name || "New room",
    kind: guess?.kind || "other",
    floor: guess?.floor || "",
    condition: guess?.condition || 0,
    observations: guess?.observations || [],
    lengthFt: 0,
    widthFt: 0,
    areaSqft: 0,
    measurementSource: "manual",
  };
}
