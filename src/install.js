// Captures Chrome's install prompt so Settings can offer "Install app".
let deferred = null;
addEventListener('beforeinstallprompt', (e) => {
  e.preventDefault();
  deferred = e;
  dispatchEvent(new Event('ttd-install-change'));
});
addEventListener('appinstalled', () => {
  deferred = null;
  dispatchEvent(new Event('ttd-install-change'));
});
export const canInstall = () => !!deferred;
export async function promptInstall() {
  if (!deferred) return false;
  deferred.prompt();
  const { outcome } = await deferred.userChoice;
  deferred = null;
  dispatchEvent(new Event('ttd-install-change'));
  return outcome === 'accepted';
}
