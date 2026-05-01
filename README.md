# gemini-stream-angular

Streaming Gemini chat in **Angular 20** using **Signals** and the official `@google/genai` SDK, with a tiny **Cloud Run** proxy so the API key stays on the server.

Companion repo for the dev.to / GDG article *"Streaming Gemini Responses in Angular with Signals — A Modern Chat UI in ~100 Lines, Shipped on Cloud Run."*

## What you get

- A standalone Angular 20 app with zoneless change detection
- A `ChatComponent` driven entirely by Signals — no RxJS, no `async` pipe
- A `GeminiService` that streams text deltas from either the SDK (local dev) or a `/api/stream` proxy (production)
- An Express server that holds the API key and forwards the stream over chunked transfer
- A multi-stage `Dockerfile` and a one-command Cloud Run deploy

## Quick start (local, SDK direct)

For a 30-second smoke test where the browser calls Gemini directly:

```bash
git clone <your-fork-url> gemini-stream-angular
cd gemini-stream-angular
npm install

# paste a key from https://aistudio.google.com/app/apikey
$EDITOR src/environments/environment.development.ts
#   geminiApiKey: 'YOUR_KEY',
#   useProxy: false,

npm start
# open http://localhost:4200
```

This mode is fine for exploration. **Do not deploy it.** Anything in `environment.development.ts` ends up in the bundle.

## Run the production-shaped setup locally

To test the same code path you will ship to Cloud Run:

```bash
npm run build:all
GEMINI_API_KEY=YOUR_KEY npm run serve:prod
# open http://localhost:8080
```

`environment.ts` (used by the production build) keeps `useProxy: true`, so the Angular service calls `/api/stream` and the Express server holds the key.

## Deploy to Cloud Run

You need the `gcloud` CLI authenticated against a project with the Cloud Run and Cloud Build APIs enabled.

```bash
gcloud run deploy gemini-stream \
  --source . \
  --region us-central1 \
  --allow-unauthenticated \
  --set-env-vars GEMINI_API_KEY=YOUR_KEY
```

Cloud Run will build the Docker image from the `Dockerfile` in this repo and give you back a `*.run.app` URL. Open it, confirm the chat works, and you're done.

To embed the live demo in a dev.to post (and earn the GDG Cloud Run badge):

```
{% embed https://gemini-stream-xxxxxx.us-central1.run.app %}
```

## Project layout

```
.
├── src/
│   ├── app/
│   │   ├── app.component.ts       # bootstraps <app-chat>
│   │   ├── app.config.ts          # provideZonelessChangeDetection()
│   │   ├── chat.component.ts      # Signals-based chat UI
│   │   └── gemini.service.ts      # streams from SDK or /api/stream
│   ├── environments/
│   │   ├── environment.ts         # production: useProxy: true
│   │   └── environment.development.ts # local: paste your key
│   ├── index.html
│   ├── main.ts
│   └── styles.css
├── server/
│   ├── index.ts                   # Express proxy + static SPA host
│   └── tsconfig.json
├── Dockerfile
├── angular.json
├── package.json
├── tsconfig.json
└── tsconfig.app.json
```

## How the streaming works

1. The user types a message and hits Send.
2. `ChatComponent.send()` pushes the message into the `messages` signal and flips `isStreaming` to true.
3. It iterates `for await (const delta of gemini.stream(...))`. Each delta calls `streaming.update((s) => s + delta)`.
4. The template re-renders only the streaming bubble, because Signals only notify dependents that actually read them.
5. When the loop ends (or the user clicks Stop, which flips `stopRequested`), the buffered text is committed to the message history.

The component code is the same whether the deltas come from `@google/genai` running in the browser or from an Express endpoint over `fetch` — that's the whole point of the abstraction.

## Switching models

Both `gemini.service.ts` (browser) and `server/index.ts` (proxy) hard-code `gemini-2.5-flash`. Change both to use a different model. For longer-context or higher-quality answers, try `gemini-2.5-pro`.

## License

MIT — see [LICENSE](./LICENSE).
