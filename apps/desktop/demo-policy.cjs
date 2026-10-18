function canOpenDemo(config, bundled) {
  return config?.channel === 'preview' && bundled === true;
}
function trustedDemoUrl(value) {
  try {
    const url = new URL(value);
    return url.protocol === 'fios-demo:' && url.host === 'app' && !url.username && !url.password;
  } catch { return false; }
}
function demoAssetPath(value, assets) {
  if (!trustedDemoUrl(value)) return null;
  try {
    const pathname = decodeURIComponent(new URL(value).pathname);
    if (pathname.includes('\\') || pathname.includes('\0') || pathname.split('/').includes('..') || /^\/api(?:\/|$)/.test(pathname)) return null;
    const relative = pathname.replace(/^\//, '');
    for (const candidate of [relative, `${relative}index.html`, `${relative}/index.html`, `${relative}.html`]) {
      if (assets.has(candidate)) return candidate;
    }
    return null;
  } catch { return null; }
}
module.exports = { canOpenDemo, trustedDemoUrl, demoAssetPath };
