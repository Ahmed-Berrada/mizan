/**
 * The speech container: sound in, text out. It has no data, no secret and no way to the internet.
 * Kept apart from the main server because the model takes about 1 GB of memory.
 */
import { serve } from '@hono/node-server';
import { Hono } from 'hono';
import { bodyLimit } from 'hono/body-limit';
import { join } from 'node:path';
import sherpa from 'sherpa-onnx-node';

import { isSound, MAX_SPEECH_BYTES, samplesOf, SPEECH_RATE } from './speech';

const dir = process.env.MIZAN_SPEECH_DIR ?? './speech';
const model = (name: string) => join(dir, name);

const recognizer = new sherpa.OfflineRecognizer({
  featConfig: { sampleRate: SPEECH_RATE, featureDim: 80 },
  modelConfig: {
    transducer: { encoder: model('encoder.int8.onnx'), decoder: model('decoder.int8.onnx'), joiner: model('joiner.int8.onnx') },
    tokens: model('tokens.txt'),
    modelType: 'nemo_transducer',
    numThreads: 3,
    provider: 'cpu',
  },
});

let busy = false;
const app = new Hono();
app.get('/healthz', (c) => c.text('ok'));
app.post('/transcribe', bodyLimit({ maxSize: MAX_SPEECH_BYTES }), async (c) => {
  const sound = new Uint8Array(await c.req.arrayBuffer());
  if (!isSound(sound)) return c.json({ error: 'bad_sound' }, 400);
  if (busy) return c.json({ error: 'busy' }, 503);
  busy = true;
  try {
    const stream = recognizer.createStream();
    stream.acceptWaveform({ samples: samplesOf(sound), sampleRate: SPEECH_RATE });
    const result = await recognizer.decodeAsync(stream);
    return c.json({ text: result.text });
  } finally {
    busy = false;
  }
});

const server = serve({ fetch: app.fetch, port: 8796, hostname: process.env.MIZAN_HOST ?? '127.0.0.1' }, () => console.info('speech ready'));
for (const signal of ['SIGINT', 'SIGTERM'] as const) process.on(signal, () => server.close(() => process.exit(0)));
