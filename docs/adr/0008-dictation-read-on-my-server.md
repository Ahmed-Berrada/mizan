# 0008. Dictated meals are read on my server

- Date: 2026-12-29
- Status: accepted

## Context
Dictation used the browser's speech recognition. On a real iPhone, in the app installed on the home screen, the microphone opens and no word ever comes ([WebKit 321436](https://bugs.webkit.org/show_bug.cgi?id=321436)). Where it works, it may send the sound to Apple or Google.

## Decision
The phone records plain sound and sends it to my server, where a second container turns it into text with Parakeet TDT 0.6B v3 (int8) through sherpa-onnx. That container has no data, no settings and no network but the one shared with the server.

## Alternatives
- The keyboard's own dictation: works, and stays as the fallback, but takes more taps.
- Recognition inside the page (WebAssembly): several hundred megabytes on the phone.
- Whisper small: slower on a processor, and invents words in silence.
- In the main server: the model takes about 1 GB, and a crash there would lock the vault.

## Consequences
- Free, and the voice stays on my network. Nothing is written to disk.
- Dictation needs the server; the text field remains.
- Words appear at the end, not while speaking.
- The model (670 MB) is downloaded once, by hand ([docs/DATA.md](../DATA.md)).
