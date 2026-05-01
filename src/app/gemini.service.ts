import { Injectable } from '@angular/core';
import { GoogleGenAI } from '@google/genai';
import { environment } from '../environments/environment';

export type ChatRole = 'user' | 'model';

export interface ChatMessage {
  role: ChatRole;
  content: string;
}

@Injectable({ providedIn: 'root' })
export class GeminiService {
  private readonly ai = environment.useProxy
    ? null
    : new GoogleGenAI({ apiKey: environment.geminiApiKey });

  /**
   * Streams text deltas for a chat history.
   *
   * - In production (`useProxy: true`) we hit `/api/stream` on the Cloud Run
   *   service, so the API key stays on the server.
   * - In local development (`useProxy: false`) we call the SDK directly with
   *   a key from `environment.development.ts`.
   *
   * The yielded type is the same in both modes, so the component code does
   * not need to know which transport is in play.
   */
  async *stream(
    history: ChatMessage[],
    shouldStop: () => boolean = () => false,
  ): AsyncGenerator<string> {
    if (environment.useProxy) {
      yield* this.streamFromProxy(history, shouldStop);
    } else {
      yield* this.streamFromSdk(history, shouldStop);
    }
  }

  private async *streamFromSdk(
    history: ChatMessage[],
    shouldStop: () => boolean,
  ): AsyncGenerator<string> {
    if (!this.ai) {
      throw new Error('Gemini SDK not initialized — check your API key.');
    }
    const response = await this.ai.models.generateContentStream({
      model: 'gemini-2.5-flash',
      contents: history.map((m) => ({
        role: m.role,
        parts: [{ text: m.content }],
      })),
    });
    for await (const chunk of response) {
      if (shouldStop()) return;
      const text = chunk.text;
      if (text) yield text;
    }
  }

  private async *streamFromProxy(
    history: ChatMessage[],
    shouldStop: () => boolean,
  ): AsyncGenerator<string> {
    const res = await fetch('/api/stream', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        contents: history.map((m) => ({
          role: m.role,
          parts: [{ text: m.content }],
        })),
      }),
    });
    if (!res.ok || !res.body) {
      const detail = await res.text().catch(() => '');
      throw new Error(`Proxy returned ${res.status} ${res.statusText}. ${detail}`);
    }
    const reader = res.body.pipeThrough(new TextDecoderStream()).getReader();
    try {
      while (true) {
        if (shouldStop()) {
          await reader.cancel();
          return;
        }
        const { value, done } = await reader.read();
        if (done) return;
        if (value) yield value;
      }
    } finally {
      reader.releaseLock();
    }
  }
}
