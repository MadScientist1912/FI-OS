const byId = (id) => document.getElementById(id);
async function refresh() {
  if (!window.fios) {
    byId('connection-title').textContent = 'Open the FI/OS desktop application';
    byId('connection-description').textContent = 'Activation is available inside the installed app.';
    return;
  }
  const state = await window.fios.status();
  byId('installation-id').value = state.installationId;
  byId('version').textContent = `Version ${state.version}`;
  byId('license-badge').textContent = state.licensed ? 'Activated' : 'Not activated';
  byId('connection-title').textContent = state.configured ? 'Secure service configured' : 'Service setup pending';
  byId('connection-description').textContent = state.configured
    ? 'An internet connection is required to open your firm’s workspaces.'
    : 'This preview is ready to install. Subscription checkout and workspaces open once the secure service is connected.';
  byId('portal').disabled = !state.portalConfigured;
  byId('import-license').disabled = !state.configured;
  byId('open-product').disabled = !state.configured || !state.licensed;
  byId('expiry').textContent = state.expiresAt ? `Licence until ${new Date(state.expiresAt * 1000).toLocaleDateString('en-GB')}` : 'Internet connection required';
}
for (const [id, method] of [['portal', 'openPortal'], ['import-license', 'importLicense'], ['open-product', 'openProduct']]) {
  byId(id).addEventListener('click', async () => {
    byId(id).disabled = true;
    try {
      const result = await window.fios[method]();
      byId('feedback').textContent = result.message ?? '';
    } catch { byId('feedback').textContent = 'The action could not be completed. Please try again.'; }
    await refresh();
  });
}
refresh().catch(() => { byId('feedback').textContent = 'Activation details could not be loaded. Restart FI/OS.'; });
setInterval(() => refresh().catch(() => {}), 30000);
