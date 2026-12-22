import { afterEach, describe, expect, it, vi } from 'vitest';
import { buildRequest } from './aiRequests';
import { AiUnavailableError } from './aiRouter';
import { onlineProvider } from './onlineAi';
import { analyzeRoomPhotos } from './vision';

const photo = 'data:image/jpeg;base64,/9j/AAAA';
const answer = (status: number, body: unknown) => vi.stubGlobal('fetch', vi.fn(async () => new Response(typeof body === 'string' ? body : JSON.stringify(body), { status })));
afterEach(() => vi.unstubAllGlobals());

describe('online AI', () => {
  it('sends only the raw job, never a prompt or schema', async () => {
    answer(200, { data: { name: 'Kitchen', kind: 'kitchen', floor: 'tile', condition: 25, observations: ['Stove is greasy; degrease.'], areaSqft: 900 } });
    const room = await analyzeRoomPhotos([onlineProvider()], [photo], 'greasy');
    expect(room).toEqual({ name: 'Kitchen', kind: 'kitchen', floor: 'tile', condition: 25, observations: ['Stove is greasy; degrease.'] });
    const sent = JSON.parse((vi.mocked(fetch).mock.calls[0][1] as RequestInit).body as string);
    expect(sent).toEqual({ task: 'room', notes: 'greasy', images: [photo] });
  });
  it('passes on the service message and lets the phone model take over when the limit is reached', async () => {
    answer(429, { error: 'daily_limit', message: 'Used up.' });
    const ask = onlineProvider().ask(buildRequest({ task: 'scope', notes: 'Mop' }));
    await expect(ask).rejects.toBeInstanceOf(AiUnavailableError);
    const phone = vi.fn(async () => ({ name: 'Office', kind: 'office' }));
    expect((await analyzeRoomPhotos([onlineProvider(), { id: 'on-phone', supportsImages: true, ask: phone }], [photo], '')).kind).toBe('office');
  });
  it('explains a lost connection, a rejected photo and a broken answer', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => { throw new TypeError('offline'); }));
    await expect(analyzeRoomPhotos([onlineProvider()], [photo], '')).rejects.toThrow('No connection');
    answer(400, { message: 'Try a new photo.' });
    await expect(analyzeRoomPhotos([onlineProvider()], [photo], '')).rejects.toThrow('Try a new photo.');
    answer(502, '<html>');
    await expect(analyzeRoomPhotos([onlineProvider()], [photo], '')).rejects.toThrow('by hand');
  });
  it('does not fill in a room from a photo that is not a room', async () => {
    answer(200, { data: { name: 'Not a room', kind: 'other', floor: '', condition: 0, observations: [] } });
    await expect(analyzeRoomPhotos([onlineProvider()], [photo], '')).rejects.toThrow('could not see a room');
  });
});
