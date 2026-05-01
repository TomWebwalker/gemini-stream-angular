import {
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  computed,
  effect,
  inject,
  signal,
  viewChild,
} from '@angular/core';
import { ChatMessage, GeminiService } from './gemini.service';

@Component({
  selector: 'app-chat',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="shell">
      <header class="topbar">
        <span class="logo">Gemini Stream</span>
        <span class="hint">Angular Signals + @google/genai</span>
      </header>

      <div class="scroller" #scroller>
        @for (m of messages(); track $index) {
          <div class="msg {{ m.role }}">{{ m.content }}</div>
        }
        @if (isStreaming() && streaming()) {
          <div class="msg model streaming">
            {{ streaming() }}<span class="cursor"></span>
          </div>
        }
        @if (messages().length === 0 && !isStreaming()) {
          <div class="empty">
            Ask Gemini anything. Watch the answer stream in word by word.
          </div>
        }
      </div>

      <form
        class="composer"
        (submit)="$event.preventDefault(); send()"
      >
        <textarea
          rows="2"
          placeholder="Ask Gemini something..."
          [value]="draft()"
          (input)="draft.set($any($event.target).value)"
          (keydown.enter)="$event.preventDefault(); send()"
        ></textarea>
        @if (isStreaming()) {
          <button type="button" class="stop" (click)="stop()">Stop</button>
        } @else {
          <button type="submit" [disabled]="!canSend()">Send</button>
        }
      </form>
    </div>
  `,
  styles: [`
    .shell {
      display: flex;
      flex-direction: column;
      height: 100dvh;
      max-width: 720px;
      margin: 0 auto;
      font-family: system-ui, -apple-system, "Segoe UI", Roboto, sans-serif;
      background: white;
      box-shadow: 0 0 40px rgba(0, 0, 0, 0.04);
    }
    .topbar {
      display: flex;
      align-items: baseline;
      justify-content: space-between;
      padding: 0.9rem 1.25rem;
      border-bottom: 1px solid #eee;
    }
    .logo { font-weight: 700; letter-spacing: -0.01em; }
    .hint { font-size: 0.8rem; color: #5f6368; }
    .scroller {
      flex: 1;
      overflow-y: auto;
      padding: 1.25rem;
      display: flex;
      flex-direction: column;
      gap: 0.75rem;
    }
    .empty {
      align-self: center;
      max-width: 420px;
      text-align: center;
      color: #5f6368;
      margin-top: 25%;
      line-height: 1.5;
    }
    .msg {
      padding: 0.75rem 1rem;
      border-radius: 14px;
      white-space: pre-wrap;
      line-height: 1.55;
      max-width: 85%;
      word-wrap: break-word;
    }
    .msg.user {
      align-self: flex-end;
      background: #4285f4;
      color: white;
    }
    .msg.model {
      align-self: flex-start;
      background: #f1f3f4;
      color: #202124;
    }
    .cursor {
      display: inline-block;
      width: 0.5ch;
      height: 1em;
      vertical-align: text-bottom;
      background: currentColor;
      margin-left: 2px;
      animation: blink 1s steps(1) infinite;
    }
    @keyframes blink { 50% { opacity: 0; } }
    .composer {
      display: flex;
      gap: 0.5rem;
      padding: 1rem;
      border-top: 1px solid #eee;
    }
    textarea {
      flex: 1;
      resize: none;
      padding: 0.75rem;
      border-radius: 12px;
      border: 1px solid #ddd;
      font: inherit;
      outline: none;
    }
    textarea:focus { border-color: #4285f4; }
    button {
      padding: 0 1.25rem;
      border-radius: 12px;
      border: none;
      background: #4285f4;
      color: white;
      font-weight: 600;
      cursor: pointer;
    }
    button.stop { background: #ea4335; }
    button:disabled { opacity: 0.5; cursor: not-allowed; }
  `],
})
export class ChatComponent {
  private gemini = inject(GeminiService);

  readonly messages = signal<ChatMessage[]>([]);
  readonly draft = signal('');
  readonly streaming = signal('');
  readonly isStreaming = signal(false);
  readonly stopRequested = signal(false);

  readonly canSend = computed(
    () => this.draft().trim().length > 0 && !this.isStreaming(),
  );

  private scroller = viewChild<ElementRef<HTMLDivElement>>('scroller');

  constructor() {
    // Read both signals so the effect re-runs on every streaming update
    // and on every message commit, then scroll to the bottom.
    effect(() => {
      this.streaming();
      this.messages().length;
      const el = this.scroller()?.nativeElement;
      if (el) {
        requestAnimationFrame(() => {
          el.scrollTop = el.scrollHeight;
        });
      }
    });
  }

  async send(): Promise<void> {
    if (!this.canSend()) return;

    const userMessage: ChatMessage = {
      role: 'user',
      content: this.draft().trim(),
    };
    this.messages.update((m) => [...m, userMessage]);
    this.draft.set('');
    this.streaming.set('');
    this.isStreaming.set(true);
    this.stopRequested.set(false);

    try {
      for await (const delta of this.gemini.stream(
        this.messages(),
        () => this.stopRequested(),
      )) {
        this.streaming.update((s) => s + delta);
      }
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      this.streaming.update((s) => s + `\n\n_Error: ${message}_`);
    } finally {
      const final = this.streaming();
      if (final) {
        this.messages.update((m) => [...m, { role: 'model', content: final }]);
      }
      this.streaming.set('');
      this.isStreaming.set(false);
    }
  }

  stop(): void {
    this.stopRequested.set(true);
  }
}
