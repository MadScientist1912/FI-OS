const { URL } = require('node:url');

function secureOrigin(value) {
  try {
    const url = new URL(value);
    if (url.protocol !== 'https:' || url.username || url.password || url.port ||
        url.hash || url.search || url.pathname !== '/' ||
        !url.hostname.includes('.') || /^(localhost|127\.|\[)/.test(url.hostname)) return null;
    return url.origin;
  } catch { return null; }
}

function validateConfig(config) {
  return Boolean(config && config.product === 'FI/OS' &&
    secureOrigin(config.appUrl) && secureOrigin(config.portalUrl) &&
    secureOrigin(config.firebaseAuthOrigin) &&
    Object.keys(config.licensePublicKeys ?? {}).length > 0);
}

function trustedNavigation(url, config, auth = false) {
  try {
    const target = new URL(url);
    if (target.protocol !== 'https:' || target.username || target.password) return false;
    const origins = [secureOrigin(config.appUrl)];
    if (auth) origins.push(secureOrigin(config.firebaseAuthOrigin), 'https://login.microsoftonline.com');
    return origins.includes(target.origin);
  } catch { return false; }
}

function leaseHeaders(url, config, token, installationId) {
  // A licence must never reach Microsoft, Stripe, Firebase Auth or another host.
  return token && trustedNavigation(url, config)
    ? { 'x-fios-license': token, 'x-fios-installation-id': installationId } : {};
}

module.exports = { secureOrigin, validateConfig, trustedNavigation, leaseHeaders };
