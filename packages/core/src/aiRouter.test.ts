import { describe, expect, it, vi } from 'vitest';
import { AiUnavailableError, routeAi, type AiRequest } from './aiRouter';

const room: AiRequest = {
  task: 'room', system: 'Survey a room', prompt: 'What is visible?', images: ['data:image/jpeg;base64,test'],
  schema: { type: 'object' },
};

describe('AI task router', () => {
  it('uses the next vision provider after an availability failure', async () => {
    const next = vi.fn().mockResolvedValue('{"kind":"kitchen","sqft":900}');
    const value = await routeAi(room, [
      { id: 'offline', supportsImages: true, ask: async () => { throw new AiUnavailableError(); } },
      { id: 'text-only', supportsImages: false, ask: async () => { throw new Error('Should not run'); } },
      { id: 'vision', supportsImages: true, ask: next },
    ]);
    expect(next).toHaveBeenCalledOnce();
    expect(value.kind).toBe('kitchen');
  });

  it('does not retry authentication or malformed results through another provider', async () => {
    const next = vi.fn();
    await expect(routeAi(room, [
      { id: 'bad-key', supportsImages: true, ask: async () => { throw new Error('AI service returned 401.'); } },
      { id: 'next', supportsImages: true, ask: next },
    ])).rejects.toThrow('401');
    expect(next).not.toHaveBeenCalled();
  });

  it('requires a photo for visual tasks', async () => {
    await expect(routeAi({ ...room, images: [] }, [])).rejects.toThrow('Choose a photo');
  });
});
