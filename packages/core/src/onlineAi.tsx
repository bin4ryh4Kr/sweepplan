// Online AI: free, no download and no key in the app. The service's source is server/ai-relay in the private repo.
import { useState, type ReactNode } from 'react';
import { Capacitor, CapacitorHttp } from '@capacitor/core';
import { AiUnavailableError, type AiProvider } from './aiRouter';
import './onlineAi.css';

const SERVICE = 'https://cleaning-ai.beautyandmusclepm.workers.dev/v1/assist';
const CONSENT = 'online-ai-ok';

export function onlineProvider(): AiProvider {
  return {
    id: 'online', supportsImages: true,
    async ask({ input }) {
      if (!input) throw new Error('This AI job cannot run online.');
      const headers = { 'Content-Type': 'application/json' };
      let status: number, raw: unknown;
      try {
        if (Capacitor.isNativePlatform()) {
          const response = await CapacitorHttp.post({ url: SERVICE, headers, data: input, connectTimeout: 15000, readTimeout: 75000 });
          status = response.status; raw = response.data;
        } else {
          const response = await fetch(SERVICE, { method: 'POST', headers, body: JSON.stringify(input), signal: AbortSignal.timeout(75000) });
          status = response.status; raw = await response.text();
        }
      } catch { throw new AiUnavailableError('No connection to the AI. Check your signal and try again, or enter the details by hand.'); }
      let body: { data?: unknown; message?: unknown } | null = null;
      try { body = typeof raw === 'string' ? JSON.parse(raw) : raw as typeof body; } catch { /* handled below */ }
      if (status === 200 && body?.data) return body.data;
      const message = typeof body?.message === 'string' ? body.message : 'The AI is not available right now. You can still enter everything by hand.';
      throw status === 400 || status === 413 ? new Error(message) : new AiUnavailableError(message);
    },
  };
}

function deviceProvider(): AiProvider {
  return { id: 'on-phone', supportsImages: true, ask: async request => (await import('./deviceAi')).askDevice(request) };
}

/** Online first. The phone's own model steps in only for people who chose to download it. */
export async function aiProviders(): Promise<AiProvider[]> {
  const { installed } = await import('./deviceAi');
  return [onlineProvider(), ...(await installed().catch(() => false) ? [deviceProvider()] : [])];
}

/** Nothing is sent until the user has seen where it goes, once per app. */
export function useAiConsent(): [boolean, ReactNode] {
  const [ok, setOk] = useState(() => { try { return localStorage.getItem(CONSENT) === '1'; } catch { return false; } });
  return [ok, ok ? null : <div className="aiConsent" role="note">
    <b>Before you use AI</b>
    <p>The photos and notes you choose are sent over the internet to our AI service, which runs on Cloudflare. They are used only to answer you. They are not stored or used to train AI.</p>
    <p>Keep people, patient information, paperwork and screens out of your photos.</p>
    <button type="button" onClick={() => { try { localStorage.setItem(CONSENT, '1'); } catch { /* ask again next time */ } setOk(true); }}>OK, use online AI</button>
  </div>];
}
