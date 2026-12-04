import { Capacitor, CapacitorHttp } from "@capacitor/core";
import { normalizeRoomGuess, type SurveyRoom } from "./roomSurvey";
import { AiUnavailableError, routeAi, type AiProvider, type AiRequest } from "./aiRouter";

export type VisionSettings = { mode: 'device' | 'endpoint'; endpoint: string; model: string; key: string };

export function deviceProvider(): AiProvider {
  return {
    id: 'on-phone', supportsImages: true,
    async ask(request) {
      const { DEVICE_OK, installed, askDevice } = await import('./deviceAi');
      if (!DEVICE_OK) throw new Error('On-phone AI works in the installed phone app.');
      if (!(await installed())) throw new Error('Download the on-phone AI model first.');
      return askDevice(request);
    },
  };
}

/** OpenAI-compatible transport; the router can later put a native provider ahead of it. */
export function compatibleProvider(settings: VisionSettings): AiProvider {
  return {
    id: "configured-endpoint",
    supportsImages: true,
    async ask(request: AiRequest): Promise<unknown> {
      let url: URL;
      try { url = new URL(settings.endpoint.trim()); }
      catch { throw new Error("Enter a valid AI endpoint."); }
      if (url.protocol !== "https:") throw new Error("Use an HTTPS AI endpoint.");
      if (!settings.model.trim()) throw new Error("Enter a vision model name.");
      for (const photo of request.images || []) {
        if (!/^data:image\/(jpeg|png|webp);base64,/.test(photo))
          throw new Error("Choose a JPEG, PNG, or WebP photo.");
      }
      const body = {
        model: settings.model.trim(),
        messages: [
          { role: "system", content: request.system },
          { role: "user", content: [
            { type: "text", text: `${request.prompt}\nReturn one JSON object matching this schema: ${JSON.stringify(request.schema)}` },
            ...(request.images || []).map(photo => ({ type: "image_url", image_url: { url: photo } })),
          ] },
        ],
      };
      const headers = {
        "Content-Type": "application/json",
        ...(settings.key ? { Authorization: `Bearer ${settings.key}` } : {}),
      };
      let status: number, data: unknown;
      try {
        if (Capacitor.isNativePlatform()) {
          const response = await CapacitorHttp.post({
            url: url.toString(), headers, data: body, connectTimeout: 15000, readTimeout: 90000,
          });
          status = response.status;
          data = response.data;
        } else {
          const response = await fetch(url.toString(), { method: "POST", headers, body: JSON.stringify(body) });
          status = response.status;
          data = await response.text();
        }
      } catch { throw new AiUnavailableError("Could not reach the AI service. Check your connection."); }
      if (status === 429 || status >= 500) throw new AiUnavailableError(`AI service returned ${status}.`);
      if (status < 200 || status >= 300)
        throw new Error(`AI service returned ${status}. Check your endpoint, key, and model.`);
      let payload: unknown;
      try { payload = typeof data === "string" ? JSON.parse(data) : data; }
      catch { throw new Error("The AI service returned invalid JSON."); }
      const message = (payload as { choices?: { message?: { content?: unknown } }[] })?.choices?.[0]?.message?.content;
      if (typeof message !== "string") throw new Error("The AI service returned no answer.");
      return message;
    },
  };
}

export async function analyzeRoomPhoto(
  photo: string,
  notes: string,
  settings: VisionSettings,
): Promise<ReturnType<typeof normalizeRoomGuess>> {
  const guess = await routeAi({
    task: "room",
    system: "You are a cleaning site survey assistant. Identify only visible facts. Never infer dimensions, square footage, or price from an image. Do not include people or personal information.",
    prompt: `Room notes: ${notes.slice(0, 1600) || "None"}. Identify the room type, visible floor, condition (0, 25, 35, or 50), and up to eight specific cleaning observations and tasks, naming the visible surface or fixture and work needed. Distinguish visible buildup from details needing confirmation; do not invent unseen work. Use an empty floor when unsure.`,
    images: [photo],
    schema: { type: "object", properties: {
      name: { type: "string" }, kind: { enum: ["bedroom", "full-bath", "half-bath", "kitchen", "living", "office", "other"] },
      floor: { enum: ["", "carpet", "tile", "wood", "concrete"] }, condition: { enum: [0, 25, 35, 50] },
      observations: { type: "array", maxItems: 8, items: { type: "string", maxLength: 240 } },
    }, required: ["name", "kind", "floor", "condition", "observations"], additionalProperties: false },
  }, [settings.mode === 'device' ? deviceProvider() : compatibleProvider(settings)]);
  return normalizeRoomGuess(guess);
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
