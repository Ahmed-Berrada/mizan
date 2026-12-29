import { DEAD_SOUND, loudness, speechEnd, toSpeechSound } from '@mizan/core';

/**
 * Records a dictated meal; my server turns it into text. The browser's own speech recognition is
 * not used: in an app on the iPhone's home screen it opens the microphone and never gives a word
 * (https://bugs.webkit.org/show_bug.cgi?id=321436), and it may send the sound to Apple.
 */

/** A pause this long after words means the meal has been said. */
const PAUSE_S = 2;
/** The server takes one minute at most. */
const MAX_MS = 55_000;
/** Allowed, but no sound at all arrives. */
const NO_SOUND_MS = 4000;
const CHUNK = 4096;

export type SpeechProblem = 'refused' | 'no_microphone' | 'dead';

export const speechAvailable = (): boolean => typeof globalThis.AudioContext === 'function' && Boolean(globalThis.navigator?.mediaDevices?.getUserMedia);

export interface Recording {
  /** Enough: use what was recorded. */
  stop: () => void;
  /** Forget it, without any answer. */
  cancel: () => void;
}

interface Handlers {
  /** How loud it is, 0 to 1, for the ring around the button. */
  level: (level: number) => void;
  done: (sound: Uint8Array<ArrayBuffer>) => void;
  fail: (problem: SpeechProblem) => void;
}

const problemOf = (error: unknown): SpeechProblem => (error instanceof Error && ['NotAllowedError', 'SecurityError'].includes(error.name) ? 'refused' : 'no_microphone');

/** Call it from a tap: an iPhone only starts sound from one. */
export function recordSpeech(on: Handlers): Recording {
  const chunks: Float32Array[] = [];
  let loudest = 0;
  let over = false;
  let timer: ReturnType<typeof setTimeout> | undefined;
  let stream: MediaStream | null = null;
  // Held here for the whole recording: Safari drops a node nobody refers to.
  let node: ScriptProcessorNode | null = null;
  const context = new AudioContext();

  /** Closes the microphone; false when it was already done. */
  const close = (): boolean => {
    if (over) return false;
    over = true;
    clearTimeout(timer);
    if (node) node.onaudioprocess = null;
    node?.disconnect();
    stream?.getTracks().forEach((track) => track.stop());
    void context.close().catch(() => undefined);
    return true;
  };
  const fail = (problem: SpeechProblem) => {
    if (close()) on.fail(problem);
  };
  const stop = () => {
    if (!close()) return;
    if (loudest < DEAD_SOUND) on.fail('dead');
    else on.done(toSpeechSound(chunks, context.sampleRate));
  };

  const start = async () => {
    const resumed = context.resume();
    const microphone = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true } });
    if (over) return microphone.getTracks().forEach((track) => track.stop());
    stream = microphone;
    await resumed.catch(() => undefined);
    // The question about the microphone can put the sound on hold again. Not awaited: it may never answer.
    if (context.state !== 'running') void context.resume().catch(() => undefined);
    const ended = speechEnd(PAUSE_S);
    node = context.createScriptProcessor(CHUNK, 1, 1);
    node.onaudioprocess = ({ inputBuffer }) => {
      const chunk = inputBuffer.getChannelData(0).slice();
      const level = loudness(chunk);
      if (level >= DEAD_SOUND && loudest < DEAD_SOUND) {
        clearTimeout(timer);
        timer = setTimeout(stop, MAX_MS);
      }
      loudest = Math.max(loudest, level);
      chunks.push(chunk);
      on.level(Math.min(1, level * 8));
      if (ended(level, chunk.length / context.sampleRate)) stop();
    };
    context.createMediaStreamSource(microphone).connect(node);
    // Without an output Safari never calls the node. It writes nothing there, so nothing is heard.
    node.connect(context.destination);
    timer = setTimeout(() => fail('dead'), NO_SOUND_MS);
  };
  start().catch((error: unknown) => fail(problemOf(error)));

  return { stop, cancel: () => void close() };
}
