import { prepareZXingModule } from 'barcode-detector';
import wasmUrl from 'zxing-wasm/reader/zxing_reader.wasm';

// Safari has no built-in barcode detector. The fallback would fetch its reader from a public
// CDN: use the copy bundled with the app instead, so scanning stays private and works offline.
prepareZXingModule({
  overrides: { locateFile: (path: string, prefix: string) => (path.endsWith('.wasm') ? wasmUrl : prefix + path) },
});

if ('serviceWorker' in navigator && window.isSecureContext) {
  // This code loads after the page's own load event: register right away.
  void navigator.serviceWorker.register('/sw.js').catch(() => undefined);
}
