// Stara kopia aplikacji (dart-tablet) została usunięta.
// Ten service worker wyłącza się sam i przenosi otwarte okna do aktualnej aplikacji w ../dart/.
self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', e => {
  e.waitUntil((async () => {
    await self.registration.unregister();
    const wins = await self.clients.matchAll({ type:'window' });
    wins.forEach(w => { try{ w.navigate(new URL('../dart/', self.registration.scope).href); }catch(err){} });
  })());
});
