if ('serviceWorker' in navigator && window.isSecureContext) {
  // This code loads after the page's own load event: register right away.
  void navigator.serviceWorker.register('/sw.js').catch(() => undefined);
}
