/* Verbrauchsabrechnung für die Mietwohnung – je Medium ein Tab.
 * Liest die Zählerreihen ('reihen') und Verträge ('tarife') aus der geladenen Haus.json.
 * Eingaben werden nur auf diesem Gerät gespeichert (localStorage).
 *
 * EINSTELLUNGEN
 */
const ABR_STANDARD_ZAEHLER = {           // vorausgewählte Zähler je Medium (Namen wie in EWH+)
  strom: ['Mietwohnung'],
  waerme: [],
  warmwasser: ['Mieter WW', 'Mieter WW?'],
  kaltwasser: ['Mieter KW', 'Mieter Waschmaschine']
};
const ABR_GRUNDPREIS_ANTEIL_MIETER = 0.5; // Vorschlag Grundgebühr Strom = Anteil am Grundpreis des Stromvertrags

(() => {
  const MEDIEN = {
    strom: {titel: 'Strom', einheit: 'kWh', preisEinheit: 'ct/kWh', faktorPreis: 0.01, passt: (z) => z.kategorie === 'Strom' && !z.ertrag && z.typ !== 'HEAT_PUMP', vertrag: 'ELECTRICITY'},
    waerme: {titel: 'Wärme', einheit: 'kWh', preisEinheit: 'ct/kWh', faktorPreis: 0.01, passt: (z) => /HEAT/.test(z.typ) && z.typ !== 'HEAT_PUMP', vertrag: null},
    warmwasser: {titel: 'Warmwasser', einheit: 'm³', preisEinheit: '€/m³', faktorPreis: 1, passt: (z) => z.typ === 'WATER_WARM', vertrag: 'WATER_WARM'},
    kaltwasser: {titel: 'Kaltwasser', einheit: 'm³', preisEinheit: '€/m³', faktorPreis: 1, passt: (z) => z.typ === 'WATER_COLD', vertrag: 'WATER_COLD'}
  };
  const VIRTUELL = ['haus-eigen', 'wasser-nicht-erfasst'];
  const T = 86400000;
  const de = d3.formatLocale({decimal: ',', thousands: '.', grouping: [3], currency: ['', ' €']});
  const f0 = de.format(',.0f'), f1 = de.format(',.1f'), f2 = de.format(',.2f'), f3 = de.format(',.3f');
  const eur = (v) => f2(v) + ' €';
  const menge = (v, e) => (e === 'm³' ? f3(v) : f1(v)) + ' ' + e;
  const iso = (d) => d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
  const tag0 = (s) => { const [y, m, d] = s.split('-').map(Number); return new Date(y, m - 1, d).getTime(); };
  const plusTage = (s, n) => { const d = new Date(tag0(s)); d.setDate(d.getDate() + n); return iso(d); };
  const dat = (t) => new Date(t).toLocaleDateString('de-DE');
  const datS = (s) => dat(tag0(s));
  const zahl = (v) => { const n = parseFloat(String(v == null ? '' : v).replace(/\./g, '').replace(',', '.')); return isFinite(n) ? n : 0; };
  const zahlTxt = (n, d) => n == null || n === '' ? '' : String(Math.round(n * 10 ** d) / 10 ** d).replace('.', ',');
  const mk = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };
  const ip = (p, t) => {
    if (!p.length || t < p[0][0] || t > p[p.length - 1][0]) return null;
    for (let i = 1; i < p.length; i++) {
      if (t <= p[i][0]) { const [t0, v0] = p[i - 1]; const [t1, v1] = p[i]; return t1 === t0 ? v1 : v0 + (v1 - v0) * (t - t0) / (t1 - t0); }
    }
    return p[p.length - 1][1];
  };

  // Stand zum Zeitpunkt t; liegt t bis zu 1 Tag vor der ersten bzw. nach der letzten Ablesung, zählt diese Ablesung
  const wert = (p, t) => {
    if (!p.length) return null;
    if (t < p[0][0] && p[0][0] - t < T) return p[0][1];
    if (t > p[p.length - 1][0] && t - p[p.length - 1][0] < T) return p[p.length - 1][1];
    return ip(p, t);
  };

  // Medien-Unterreiter
  document.querySelectorAll('.abr-mtab').forEach((b) => b.addEventListener('click', () => {
    document.querySelectorAll('.abr-mtab').forEach((x) => x.classList.toggle('abr-mtab-on', x === b));
    document.querySelectorAll('.abr-box').forEach((box) => { box.hidden = box.dataset.medium !== b.dataset.medium; });
  }));

  const speicherKey = (m) => 'ewh-abrechnung-' + m;
  const laden = (m) => { try { return JSON.parse(localStorage.getItem(speicherKey(m)) || 'null'); } catch (e) { return null; } };
  const speichern = (m, st) => { try { localStorage.setItem(speicherKey(m), JSON.stringify(st)); } catch (e) { /* egal */ } };

  const vorschlag = (m, zaehler, tarife) => {
    const med = MEDIEN[m];
    const namen0 = ABR_STANDARD_ZAEHLER[m] || [];
    const basis = zaehler.filter((z) => namen0.includes(z.name));
    const liste = basis.length ? basis : zaehler;
    const letzte = Math.min(...liste.map((z) => z.punkte[z.punkte.length - 1][0]));
    const erste = Math.max(...liste.map((z) => z.punkte[0][0]));
    const ende = iso(new Date(letzte));
    const jan = new Date(letzte).getFullYear() + '-01-01';
    const start = tag0(jan) >= erste - T ? jan : iso(new Date(erste));
    let preis = 0, grund = 0;
    const k = (tarife || []).filter((x) => x.typ === med.vertrag && Number(x.arbeitspreisCent) > 0)
      .sort((a, b) => (Date.parse(b.ende) || 9e15) - (Date.parse(a.ende) || 9e15))[0];
    if (k) {
      const brutto = (cent, istBrutto, st) => Number(cent) * (istBrutto === false || istBrutto === 'false' ? 1 + Number(st) : 1);
      const cent = brutto(k.arbeitspreisCent, k.arbeitspreisBrutto, k.steuer) + (m === 'kaltwasser' ? brutto(k.abwasserCent, k.abwasserBrutto, k.abwasserSteuer) : 0);
      preis = m === 'strom' || m === 'waerme' ? cent : cent / 100 * 1000; // ct/kWh bzw. €/m³ (Wasser in EWH+ in ct/l)
      if (m === 'strom') grund = Number(k.grundpreis) / (Number(k.grundpreisMonate) || 12) * ABR_GRUNDPREIS_ANTEIL_MIETER * (k.grundpreisBrutto === false || k.grundpreisBrutto === 'false' ? 1 + Number(k.steuer) : 1);
    }
    const namen = zaehler.map((z) => z.name);
    return {
      zaehler: (ABR_STANDARD_ZAEHLER[m] || []).filter((n) => namen.includes(n)),
      start, ende, empfaenger: '', voraus: '',
      perioden: [{von: start, bis: ende, preis: zahlTxt(preis, 4), grund: zahlTxt(grund, 2)}]
    };
  };

  const rechnen = (m, st, zaehler) => {
    const med = MEDIEN[m];
    const fehler = [], hinweise = [];
    if (!st.start || !st.ende || st.ende < st.start) fehler.push('Bitte einen gültigen Abrechnungszeitraum wählen.');
    const per = st.perioden.slice().sort((a, b) => (a.von || '').localeCompare(b.von || ''));
    if (!fehler.length) {
      if (per[0].von !== st.start) fehler.push('Der erste Tarifzeitraum muss am ' + datS(st.start) + ' beginnen.');
      if (per[per.length - 1].bis !== st.ende) fehler.push('Der letzte Tarifzeitraum muss am ' + datS(st.ende) + ' enden.');
      for (let i = 0; i < per.length; i++) {
        if (!per[i].von || !per[i].bis || per[i].bis < per[i].von) fehler.push('Tarifzeitraum ' + (i + 1) + ': Datum prüfen.');
        if (i && per[i].von !== plusTage(per[i - 1].bis, 1)) fehler.push('Tarifzeiträume ' + i + ' und ' + (i + 1) + ' schließen nicht lückenlos aneinander an.');
      }
    }
    const gewaehlt = zaehler.filter((z) => st.zaehler.includes(z.name));
    if (!gewaehlt.length) fehler.push('Bitte mindestens einen Zähler wählen.');
    if (fehler.length) return {fehler};
    const tS = tag0(st.start), tE = tag0(plusTage(st.ende, 1));
    for (const z of gewaehlt) {
      const p = z.punkte;
      if (wert(p, tS) == null || wert(p, tE) == null) {
        fehler.push(z.name + ': Ablesungen reichen nur von ' + dat(p[0][0]) + ' bis ' + dat(p[p.length - 1][0]) + '. Der Abrechnungszeitraum muss darin liegen – für den Stichtag bitte am Anfangs- bzw. Endtag ablesen.');
      }
      for (let i = 1; i < (z.segmente || []).length; i++) {
        const a = z.segmente[i - 1], b = z.segmente[i];
        const lueckeImZeitraum = Math.min(b.von, tE) - Math.max(a.bis, tS);
        if (lueckeImZeitraum > T) hinweise.push(z.name + ': Zählerwechsel im Zeitraum (' + a.name + ' bis ' + dat(a.bis) + ', ' + b.name + ' ab ' + dat(b.von) + '). Verbrauch zwischen diesen beiden Ablesungen ist nicht erfasst.');
      }
    }
    if (fehler.length) return {fehler};
    const stand = (z, t) => {
      const segs = z.segmente && z.segmente.length ? z.segmente : [{versatz: 0, name: z.name, von: -Infinity, bis: Infinity}];
      let seg = segs.find((x) => x.von - T <= t && t <= x.bis + T);
      if (!seg) seg = segs.find((x) => x.von > t) || segs[segs.length - 1];
      const v = wert(z.punkte, t);
      const roh = v - seg.versatz;
      const vor = z.punkte.filter((q) => q[0] <= t).pop(), nach = z.punkte.find((q) => q[0] >= t);
      const exakt = !!((vor && Math.abs(vor[0] - t) < T) || (nach && Math.abs(nach[0] - t) < T));
      return {roh: roh * z.mengenFaktor, zaehler: seg.name, exakt, vor: vor ? vor[0] : null, nach: nach ? nach[0] : null};
    };
    const zeilen = [];
    let summeMenge = 0, summeArbeit = 0, summeGrund = 0;
    for (const pr of per) {
      const a = tag0(pr.von), b = tag0(plusTage(pr.bis, 1));
      const tage = Math.round((b - a) / T);
      const proZaehler = gewaehlt.map((z) => ({name: z.name, menge: (wert(z.punkte, b) - wert(z.punkte, a)) * z.mengenFaktor, anfang: stand(z, a), ende: stand(z, b)}));
      const mg = proZaehler.reduce((s, x) => s + x.menge, 0);
      const preis = zahl(pr.preis) * med.faktorPreis;
      const grundMonat = zahl(pr.grund);
      const arbeit = mg * preis, grund = grundMonat * 12 / 365 * tage;
      summeMenge += mg; summeArbeit += arbeit; summeGrund += grund;
      zeilen.push({von: pr.von, bis: pr.bis, tage, proZaehler, menge: mg, preisTxt: pr.preis, grundMonat, arbeit, grund});
    }
    const gesamt = Math.round((summeArbeit + summeGrund) * 100) / 100;
    const voraus = zahl(st.voraus);
    return {zeilen, gewaehlt, summeMenge, summeArbeit, summeGrund, gesamt, voraus, saldo: Math.round((gesamt - voraus) * 100) / 100, hinweise, med};
  };

  const ergebnisZeichnen = (box, m, st, zaehler) => {
    const r = rechnen(m, st, zaehler);
    const out = box.querySelector('.abr-ergebnis');
    out.replaceChildren();
    if (r.fehler) { for (const t of r.fehler) out.append(mk('p', 'abr-fehler', t)); return; }
    const med = r.med;
    out.append(mk('h3', 'abr-druck-titel', 'Verbrauchsabrechnung ' + med.titel + (st.empfaenger ? ' – ' + st.empfaenger : '')));
    out.append(mk('p', 'abr-meta', 'Abrechnungszeitraum ' + datS(st.start) + ' – ' + datS(st.ende) + ' · Zähler: ' + r.gewaehlt.map((z) => z.name).join(', ')));
    const tab = mk('table', 'ewh-table abr-tab');
    const kopf = mk('tr');
    kopf.append(mk('th', '', 'Zeitraum / Tarif'), mk('th', 'ewh-num', 'Verbrauch'), mk('th', 'ewh-num', 'Betrag'));
    const thead = mk('thead'); thead.append(kopf); tab.append(thead);
    const tb = mk('tbody');
    for (const z of r.zeilen) {
      const tr = mk('tr');
      const c = mk('td');
      c.append(mk('div', 'abr-z', datS(z.von) + ' – ' + datS(z.bis)),
        mk('div', 'abr-d', z.tage + ' Tage · ' + (z.preisTxt || '0') + ' ' + med.preisEinheit + ' = ' + eur(z.arbeit)),
        mk('div', 'abr-d', 'Grundgebühr ' + f2(z.grundMonat) + ' €/Monat anteilig = ' + eur(z.grund)));
      tr.append(c, mk('td', 'ewh-num', menge(z.menge, med.einheit)), mk('td', 'ewh-num', eur(z.arbeit + z.grund)));
      tb.append(tr);
    }
    const summe = mk('tr', 'ewh-summe');
    const sc = mk('td'); sc.append(mk('div', '', 'Gesamt'), mk('div', 'abr-d', 'Arbeit ' + eur(r.summeArbeit) + ' + Grund ' + eur(r.summeGrund)));
    summe.append(sc, mk('td', 'ewh-num', menge(r.summeMenge, med.einheit)), mk('td', 'ewh-num', eur(r.gesamt)));
    tb.append(summe);
    if (r.voraus) {
      const v = mk('tr'); v.append(mk('td', '', 'abzüglich Vorauszahlungen'), mk('td'), mk('td', 'ewh-num', '− ' + eur(r.voraus))); tb.append(v);
    }
    const sz = mk('tr', 'ewh-saldozeile');
    sz.append(mk('td', '', r.voraus ? (r.saldo >= 0 ? 'Nachzahlung Mieter' : 'Guthaben Mieter') : 'Zu zahlen'), mk('td'), mk('td', 'ewh-num', eur(Math.abs(r.saldo))));
    tb.append(sz);
    tab.append(tb);
    const wrap = mk('div', 'ewh-tablewrap'); wrap.append(tab); out.append(wrap);

    // Zählerstände
    out.append(mk('h4', '', 'Zählerstände'));
    const zt = mk('table', 'ewh-table abr-tab');
    const zk = mk('tr'); for (const h of ['Zähler', 'Anfang ' + datS(st.start), 'Ende ' + datS(st.ende), 'Verbrauch']) zk.append(mk('th', /Stand|Verbrauch/.test(h) ? 'ewh-num' : '', h));
    const zh = mk('thead'); zh.append(zk); zt.append(zh);
    const zb = mk('tbody');
    let geschaetzt = false;
    for (const z of r.gewaehlt) {
      const a = r.zeilen[0].proZaehler.find((x) => x.name === z.name).anfang;
      const e = r.zeilen[r.zeilen.length - 1].proZaehler.find((x) => x.name === z.name).ende;
      const mg = r.zeilen.reduce((sum, zl) => sum + zl.proZaehler.find((x) => x.name === z.name).menge, 0);
      geschaetzt = geschaetzt || !a.exakt || !e.exakt;
      const tr = mk('tr');
      const wechsel = a.zaehler !== e.zaehler;
      const zelle = (x) => { const td = mk('td', 'ewh-num', (z.mengenFaktor === 1 ? f1(x.roh) : f3(x.roh)) + (x.exakt ? '' : ' *')); if (wechsel) td.append(mk('div', 'abr-d', x.zaehler)); return td; };
      tr.append(mk('td', '', z.name), zelle(a), zelle(e), mk('td', 'ewh-num', menge(mg, med.einheit)));
      zb.append(tr);
    }
    zt.append(zb);
    const zw = mk('div', 'ewh-tablewrap'); zw.append(zt); out.append(zw);
    const fuss = mk('div', 'abr-fuss');
    if (r.gewaehlt.some((z) => z.segmente && z.segmente.length > 1)) fuss.append(mk('p', '', 'Bei Zählerwechsel: Verbrauch = alter Zähler bis zum Ausbau + neuer Zähler ab Einbau.'));
    if (geschaetzt) fuss.append(mk('p', '', '* Stand zum Stichtag rechnerisch ermittelt (linear zwischen den Ablesungen davor und danach).'));
    fuss.append(mk('p', '', 'Grundgebühr anteilig nach Tagen (Monatsbetrag × 12 ÷ 365 × Tage). Preise brutto.'));
    for (const h of r.hinweise) fuss.append(mk('p', 'abr-warn', h));
    out.append(fuss);
  };

  const formular = (box, m) => {
    const z = dash.data('reihen'), t = dash.data('tarife');
    const zaehler = (z.status === 'ok' ? z.data : []).filter((x) => !VIRTUELL.includes(x.id) && MEDIEN[m].passt(x));
    box.replaceChildren();
    if (z.status !== 'ok') { box.append(mk('p', 'ewh-empty', 'Bitte zuerst Haus.json laden.')); return; }
    if (!zaehler.length) {
      box.append(mk('p', 'ewh-empty', 'Für ' + MEDIEN[m].titel + ' gibt es in EWH+ noch keinen passenden Zähler. Lege dort einen Zähler an (z. B. Wärmemengenzähler der Mietwohnung) und lade die Datei neu.'));
      return;
    }
    let st = laden(m) || vorschlag(m, zaehler, t.status === 'ok' ? t.data : []);
    st.zaehler = st.zaehler.filter((n) => zaehler.some((x) => x.name === n));
    const merke = () => { speichern(m, st); ergebnisZeichnen(box, m, st, zaehler); };

    const form = mk('div', 'abr-form');
    // Zähler
    const fz = mk('fieldset', 'abr-feld'); fz.append(mk('legend', '', 'Zähler'));
    for (const x of zaehler) {
      const l = mk('label', 'abr-check'); const c = mk('input'); c.type = 'checkbox'; c.checked = st.zaehler.includes(x.name);
      c.addEventListener('change', () => { st.zaehler = zaehler.filter((y) => y === x ? c.checked : st.zaehler.includes(y.name)).map((y) => y.name); merke(); });
      l.append(c, ' ' + x.name + (x.untertitel ? ' · ' + x.untertitel : '')); fz.append(l);
    }
    form.append(fz);
    // Zeitraum + Empfänger
    const fzr = mk('fieldset', 'abr-feld abr-reihe'); fzr.append(mk('legend', '', 'Abrechnung'));
    const feld = (label, typ, wert, onch, cls) => { const l = mk('label', 'abr-in' + (cls ? ' ' + cls : '')); l.append(mk('span', '', label)); const i = mk('input'); i.type = typ; i.value = wert || ''; if (typ === 'text') i.inputMode = 'decimal'; i.addEventListener('change', () => onch(i.value, i)); l.append(i); return l; };
    fzr.append(
      feld('Von', 'date', st.start, (v) => { st.start = v; st.perioden[0].von = v; neuZeichnen(); }),
      feld('Bis', 'date', st.ende, (v) => { st.ende = v; st.perioden[st.perioden.length - 1].bis = v; neuZeichnen(); }),
      feld('Mieter / Wohnung', 'search', st.empfaenger, (v) => { st.empfaenger = v; merke(); }, 'abr-breit'),
      feld('Vorauszahlungen gesamt (€)', 'text', st.voraus, (v) => { st.voraus = v; merke(); })
    );
    fzr.querySelectorAll('input[type=search]').forEach((i) => { i.inputMode = 'text'; });
    form.append(fzr);
    // Tarifzeiträume
    const ft = mk('fieldset', 'abr-feld'); ft.append(mk('legend', '', 'Tarifzeiträume'));
    st.perioden.forEach((pr, i) => {
      const zeile = mk('div', 'abr-reihe abr-periode');
      zeile.append(mk('span', 'abr-nr', String(i + 1)),
        feld('Von', 'date', pr.von, (v) => { pr.von = v; if (i === 0) st.start = v; else st.perioden[i - 1].bis = plusTage(v, -1); neuZeichnen(); }),
        feld('Bis', 'date', pr.bis, (v) => { pr.bis = v; if (i === st.perioden.length - 1) st.ende = v; else st.perioden[i + 1].von = plusTage(v, 1); neuZeichnen(); }),
        feld('Arbeitspreis (' + MEDIEN[m].preisEinheit + ')', 'text', pr.preis, (v) => { pr.preis = v; merke(); }),
        feld('Grundgebühr (€/Monat)', 'text', pr.grund, (v) => { pr.grund = v; merke(); }));
      if (st.perioden.length > 1) {
        const x = mk('button', 'abr-x', '✕'); x.type = 'button'; x.title = 'Zeitraum entfernen'; x.setAttribute('aria-label', 'Tarifzeitraum ' + (i + 1) + ' entfernen');
        x.addEventListener('click', () => {
          if (i > 0) st.perioden[i - 1].bis = pr.bis; else st.perioden[1].von = pr.von;
          st.perioden.splice(i, 1); neuZeichnen();
        });
        zeile.append(x);
      }
      ft.append(zeile);
    });
    const plus = mk('button', 'abr-plus', '+ Tarifzeitraum (Tarifwechsel)'); plus.type = 'button';
    plus.addEventListener('click', () => {
      const letzte = st.perioden[st.perioden.length - 1];
      const a = tag0(letzte.von), b = tag0(letzte.bis);
      const mitte = iso(new Date(a + Math.floor((b - a) / T / 2) * T));
      const neu = {von: plusTage(mitte, 1), bis: letzte.bis, preis: letzte.preis, grund: letzte.grund};
      letzte.bis = mitte;
      st.perioden.push(neu); neuZeichnen();
    });
    ft.append(plus, mk('p', 'abr-tipp', 'Beim Tarifwechsel das Ende des ersten Zeitraums auf den letzten Tag des alten Tarifs setzen – der nächste beginnt automatisch am Folgetag.'));
    form.append(ft);
    const knoepfe = mk('div', 'abr-reihe');
    const druck = mk('button', 'abr-druck', 'Drucken / als PDF speichern'); druck.type = 'button';
    druck.addEventListener('click', () => { document.body.classList.add('druck-abrechnung'); setTimeout(() => window.print(), 50); });
    const reset = mk('button', 'abr-reset', 'Zurücksetzen'); reset.type = 'button';
    reset.addEventListener('click', () => { localStorage.removeItem(speicherKey(m)); st = vorschlag(m, zaehler, t.status === 'ok' ? t.data : []); neuZeichnen(); });
    knoepfe.append(druck, reset);
    form.append(knoepfe);
    box.append(form, mk('div', 'abr-ergebnis'));
    const neuZeichnen = () => { speichern(m, st); formular(box, m); };
    ergebnisZeichnen(box, m, st, zaehler);
  };
  window.addEventListener('afterprint', () => document.body.classList.remove('druck-abrechnung'));

  dash.draw('abrechnung', (box) => {
    const z = dash.data('reihen');
    const sig = z.status + ':' + (z.data ? z.data.length : 0) + ':' + (z.status === 'ok' ? z.data.map((x) => x.letzteAblesung).join() : '');
    if (box._sig === sig) return; // nur neu aufbauen, wenn neue Daten geladen wurden (Eingaben nicht verlieren)
    box._sig = sig;
    formular(box, box.dataset.medium);
  });
})();
