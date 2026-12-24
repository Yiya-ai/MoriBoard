// The standalone editor can reopen offline. Do not initiate installation
// from collaboration links or the HTTP-to-HTTPS migration page.
if (import.meta.env.PROD && 'serviceWorker' in navigator && window.isSecureContext &&
    !location.search && !location.hash.startsWith('#room=')) {
  const install = () => {
    void navigator.serviceWorker.register('/sw.js', {updateViaCache:'none'}).catch(() => {
      // The online app still works in private browsing or if storage is full.
    })
  }
  if (document.readyState === 'complete') install()
  else window.addEventListener('load',install,{once:true})
}
