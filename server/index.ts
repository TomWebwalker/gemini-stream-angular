import express, { Request, Response } from 'express';
import path from 'node:path';
import { GoogleGenAI } from '@google/genai';

const apiKey = process.env['GEMINI_API_KEY'];
if (!apiKey) {
  console.error('Missing GEMINI_API_KEY environment variable.');
  process.exit(1);
}

const app = express();
const ai = new GoogleGenAI({ apiKey });

const STATIC_ROOT = path.resolve(__dirname, '../../dist/gemini-stream/browser');

app.use(express.json({ limit: '4mb' }));
app.use(express.static(STATIC_ROOT));

app.post('/api/stream', async (req: Request, res: Response) => {
  res.setHeader('Content-Type', 'text/plain; charset=utf-8');
  res.setHeader('Transfer-Encoding', 'chunked');
  res.setHeader('Cache-Control', 'no-store');

  const { contents } = req.body ?? {};
  if (!Array.isArray(contents) || contents.length === 0) {
    res.status(400).end('Invalid request: expected { contents: [...] }');
    return;
  }

  let aborted = false;
  req.on('close', () => {
    aborted = true;
  });

  try {
    const stream = await ai.models.generateContentStream({
      model: 'gemini-2.5-flash',
      contents,
    });

    for await (const chunk of stream) {
      if (aborted) break;
      const text = chunk.text;
      if (text) res.write(text);
    }
    res.end();
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    if (!res.headersSent) {
      res.status(500).end(`Gemini error: ${message}`);
    } else {
      res.write(`\n\n[error: ${message}]`);
      res.end();
    }
  }
});

// SPA fallback: every other GET serves the Angular index.html.
app.get('*', (_req, res) => {
  res.sendFile(path.join(STATIC_ROOT, 'index.html'));
});

const port = Number(process.env['PORT'] ?? 8080);
app.listen(port, () => {
  console.log(`gemini-stream listening on :${port}`);
});
