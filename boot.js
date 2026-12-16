(() => {
  const KEY = 'ewh-haus-json';
  const KEY_AT = 'ewh-haus-json-geladen';
  const stand = document.getElementById('app-stand');
  const leer = document.getElementById('app-leer');
  const datum = (iso) => { const d = new Date(iso); return isNaN(d) ? '' : d.toLocaleDateString('de-DE') + ' ' + d.toLocaleTimeString('de-DE', {hour: '2-digit', minute: '2-digit'}); };
  const zeige = (json, geladen) => {
    leer.hidden = true;
    const alt = (Date.now() - Date.parse(json.lastUpdated)) / 86400000;
    stand.textContent = 'EWH+-Stand: ' + datum(json.lastUpdated) + (geladen ? ' · geladen ' + datum(geladen) : '');
    stand.classList.toggle('app-alt', alt > 14);
    dash._setRaw(json);
  };
  const lade = (text) => {
    let json;
    try { json = JSON.parse(text); } catch (e) { alert('Die Datei ist keine gültige JSON-Datei.'); return; }
    if (!json || !Array.isArray(json.counters)) { alert('In der Datei stehen keine EWH+-Zähler. Bitte die EWH+-Sicherung (z. B. Haus.json) wählen.'); return; }
    const jetzt = new Date().toISOString();
    try { localStorage.setItem(KEY, text); localStorage.setItem(KEY_AT, jetzt); } catch (e) { /* Speicher voll: nur anzeigen */ }
    zeige(json, jetzt);
  };
  document.getElementById('app-datei').addEventListener('change', (ev) => {
    const f = ev.target.files && ev.target.files[0];
    if (!f) return;
    f.text().then(lade);
    ev.target.value = '';
  });
  // Drag & Drop am PC
  document.addEventListener('dragover', (e) => e.preventDefault());
  document.addEventListener('drop', (e) => { e.preventDefault(); const f = e.dataTransfer.files[0]; if (f) f.text().then(lade); });
  // Tabs und Größe: neu zeichnen
  new MutationObserver(() => dash._render()).observe(document.body, {subtree: true, attributes: true, attributeFilter: ['hidden']});
  window.addEventListener('resize', () => dash._render());
  const gespeichert = localStorage.getItem(KEY);
  if (gespeichert) { try { zeige(JSON.parse(gespeichert), localStorage.getItem(KEY_AT)); } catch (e) { dash._setRaw(null); } }
  else dash._setRaw(null);
  if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(() => {});
})();
