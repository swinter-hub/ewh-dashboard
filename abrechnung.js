/* Verbrauchs- und Nebenkostenabrechnung für die Mietwohnung.
 * Liest die Zählerreihen ('reihen') und Verträge ('tarife') aus der geladenen Haus.json.
 * Alle Eingaben (auch Namen und Anschriften) bleiben nur auf diesem Gerät (localStorage).
 *
 * EINSTELLUNGEN
 */
const ABR_STANDARD_ZAEHLER = {           // vorausgewählte Zähler der Mietwohnung je Medium (Namen wie in EWH+)
  strom: ['Mietwohnung'],
  waerme: [],
  warmwasser: ['Mieter WW', 'Mieter WW?'],
  kaltwasser: ['Mieter KW', 'Mieter Waschmaschine']
};
const ABR_HAUPTZAEHLER = {               // nur Modus Heizkostenverordnung: Gesamtverbrauch des Gebäudes ('' = Summe aller Zähler)
  strom: 'Winter Verbrauch 1.8.0',
  waerme: '',
  warmwasser: '',
  kaltwasser: 'Wasserhauptanschluss'
};
const ABR_GRUNDKOSTEN_ANTEIL = {strom: 50, waerme: 50, warmwasser: 50, kaltwasser: 50}; // Vorschlag Grundgebühr Mietwohnung = % des Grundpreises aus EWH+
const ABR_SCHAETZ_BASIS_TAGE = 30;       // Hochrechnung fehlender Stichtagswerte aus mindestens so vielen Tagen Verbrauch

(() => {
  const MEDIEN = {
    strom: {titel: 'Strom', einheit: 'kWh', preisEinheit: 'ct/kWh', faktorPreis: 0.01, passt: (z) => z.kategorie === 'Strom' && !z.ertrag && z.typ !== 'HEAT_PUMP', vertrag: 'ELECTRICITY', hkv: false},
    waerme: {titel: 'Wärme (Heizung)', einheit: 'kWh', preisEinheit: 'ct/kWh', faktorPreis: 0.01, passt: (z) => /HEAT/.test(z.typ) && z.typ !== 'HEAT_PUMP', vertrag: null, hkv: true},
    warmwasser: {titel: 'Warmwasser', einheit: 'm³', preisEinheit: '€/m³', faktorPreis: 1, passt: (z) => z.typ === 'WATER_WARM', vertrag: 'WATER_WARM', hkv: true},
    kaltwasser: {titel: 'Kaltwasser / Abwasser', einheit: 'm³', preisEinheit: '€/m³', faktorPreis: 1, passt: (z) => z.typ === 'WATER_COLD', vertrag: 'WATER_COLD', hkv: false}
  };
  const REIHENFOLGE = ['strom', 'waerme', 'warmwasser', 'kaltwasser'];
  const VIRTUELL = ['haus-eigen', 'wasser-nicht-erfasst'];
  const SUMME = '__summe__';
  const T = 86400000;
  const de = d3.formatLocale({decimal: ',', thousands: '.', grouping: [3], currency: ['', ' €']});
  const f1 = de.format(',.1f'), f2 = de.format(',.2f'), f3 = de.format(',.3f'), f4 = de.format(',.4f');
  const eur = (v) => f2(v) + ' €';
  const menge = (v, e) => (e === 'm³' ? f3(v) : f1(v)) + ' ' + e;
  const iso = (d) => d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
  const tag0 = (s) => { const [y, m, d] = s.split('-').map(Number); return new Date(y, m - 1, d).getTime(); };
  const plusTage = (s, n) => { const d = new Date(tag0(s)); d.setDate(d.getDate() + n); return iso(d); };
  const plusMonate = (s, n) => { const d = new Date(tag0(s)); d.setMonth(d.getMonth() + n); return iso(d); };
  const dat = (t) => new Date(t).toLocaleDateString('de-DE', {day: '2-digit', month: '2-digit', year: 'numeric'});
  const datS = (s) => dat(tag0(s));
  const zahl = (v) => { const t = String(v == null ? '' : v).trim(); const n = parseFloat(/,/.test(t) ? t.replace(/\./g, '').replace(',', '.') : t); return isFinite(n) ? n : 0; };
  const zahlTxt = (n, d) => n == null || n === '' ? '' : String(Math.round(n * 10 ** d) / 10 ** d).replace('.', ',');
  const mk = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };
  const ip = (p, t) => {
    if (!p.length || t < p[0][0] || t > p[p.length - 1][0]) return null;
    for (let i = 1; i < p.length; i++) {
      if (t <= p[i][0]) { const [t0, v0] = p[i - 1]; const [t1, v1] = p[i]; return t1 === t0 ? v1 : v0 + (v1 - v0) * (t - t0) / (t1 - t0); }
    }
    return p[p.length - 1][1];
  };

  /* Stand zum Zeitpunkt t mit Art der Ermittlung:
   *  abgelesen     – Ablesung innerhalb eines Tages um t
   *  interpoliert  – linear zwischen Ablesung davor und danach
   *  hochgerechnet – außerhalb der Ablesungen, aus dem Ø-Verbrauch der nächstgelegenen ≥ 30 Tage geschätzt */
  const wert = (p, t) => {
    if (!p.length) return null;
    const nah = p.find((q) => Math.abs(q[0] - t) < T);
    const vor = p.filter((q) => q[0] <= t).pop() || null, nach = p.find((q) => q[0] >= t) || null;
    if (nah) return {v: t < p[0][0] ? p[0][1] : t > p[p.length - 1][0] ? p[p.length - 1][1] : ip(p, t), art: 'abgelesen', vor, nach, tage: 0};
    if (t >= p[0][0] && t <= p[p.length - 1][0]) return {v: ip(p, t), art: 'interpoliert', vor, nach, tage: 0};
    if (p.length < 2) return null;
    const B = ABR_SCHAETZ_BASIS_TAGE * T;
    if (t > p[p.length - 1][0]) {
      const l = p[p.length - 1];
      const k = p.slice(0, -1).filter((q) => l[0] - q[0] >= B).pop() || p[0];
      const rate = (l[1] - k[1]) / (l[0] - k[0]);
      return {v: l[1] + rate * (t - l[0]), art: 'hochgerechnet', vor: l, nach: null, tage: Math.round((t - l[0]) / T), basis: [k[0], l[0]]};
    }
    const f = p[0];
    const k = p.slice(1).find((q) => q[0] - f[0] >= B) || p[p.length - 1];
    const rate = (k[1] - f[1]) / (k[0] - f[0]);
    return {v: Math.max(0, f[1] - rate * (f[0] - t)), art: 'hochgerechnet', vor: null, nach: f, tage: Math.round((f[0] - t) / T), basis: [f[0], k[0]]};
  };

  // Unterreiter
  document.querySelectorAll('.abr-mtab').forEach((b) => b.addEventListener('click', () => {
    document.querySelectorAll('.abr-mtab').forEach((x) => x.classList.toggle('abr-mtab-on', x === b));
    document.querySelectorAll('.abr-box').forEach((box) => { box.hidden = box.dataset.medium !== b.dataset.medium; });
  }));

  // Speicher
  const lies = (k) => { try { return JSON.parse(localStorage.getItem(k) || 'null'); } catch (e) { return null; } };
  const schreib = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) { /* egal */ } };
  const KEY_STAMM = 'ewh-abrechnung-stamm';
  const keyMedium = (m) => 'ewh-abrechnung-v2-' + m;
  const stammStandard = () => ({vermieter: '', vermieterAnschrift: '', mieter: '', mieterAnschrift: '', objekt: '', iban: '', ziel: '30', ort: '', datum: iso(new Date()), medien: ['strom']});
  let stamm = Object.assign(stammStandard(), lies(KEY_STAMM) || {});
  const merkeStamm = () => schreib(KEY_STAMM, stamm);

  const zaehlerFuer = (m) => { const z = dash.data('reihen'); return (z.status === 'ok' ? z.data : []).filter((x) => !VIRTUELL.includes(x.id) && MEDIEN[m].passt(x)); };
  const tarifDaten = () => { const t = dash.data('tarife'); return t.status === 'ok' ? t.data : []; };

  const vorschlag = (m, zaehler) => {
    const med = MEDIEN[m];
    const namen = zaehler.map((z) => z.name);
    const auswahl = (ABR_STANDARD_ZAEHLER[m] || []).filter((n) => namen.includes(n));
    const liste = zaehler.filter((z) => auswahl.includes(z.name));
    const basis = liste.length ? liste : zaehler;
    const letzte = basis.length ? Math.min(...basis.map((z) => z.punkte[z.punkte.length - 1][0])) : Date.now();
    const jahr = new Date(letzte).getFullYear();
    const start = (new Date(letzte).getMonth() >= 10 ? jahr : jahr - 1) + '-01-01'; // ab November: laufendes Jahr, sonst Vorjahr
    const ende = start.slice(0, 4) + '-12-31';
    let preis = 0, grund = 0;
    const k = tarifDaten().filter((x) => x.typ === med.vertrag && Number(x.arbeitspreisCent) > 0)
      .sort((a, b) => (Date.parse(b.ende) || 9e15) - (Date.parse(a.ende) || 9e15))[0];
    if (k) {
      const brutto = (cent, istBrutto, st) => Number(cent) * (istBrutto === false || istBrutto === 'false' ? 1 + Number(st) : 1);
      const cent = brutto(k.arbeitspreisCent, k.arbeitspreisBrutto, k.steuer) + (m === 'kaltwasser' ? brutto(k.abwasserCent, k.abwasserBrutto, k.abwasserSteuer) : 0);
      preis = med.einheit === 'kWh' ? cent : cent / 100 * 1000; // ct/kWh bzw. €/m³ (Wasser in EWH+ in ct/l)
      grund = Number(k.grundpreis) / (Number(k.grundpreisMonate) || 12) * (ABR_GRUNDKOSTEN_ANTEIL[m] != null ? ABR_GRUNDKOSTEN_ANTEIL[m] : 50) / 100 * (k.grundpreisBrutto === false || k.grundpreisBrutto === 'false' ? 1 + Number(k.steuer) : 1);
    }
    const haupt = ABR_HAUPTZAEHLER[m] && namen.includes(ABR_HAUPTZAEHLER[m]) ? ABR_HAUPTZAEHLER[m] : SUMME;
    return {
      v: 3, zaehler: auswahl, haupt, start, ende, voraus: '', modus: 'tarif',
      perioden: [{von: start, bis: ende, preis: zahlTxt(preis, 4), grund: zahlTxt(grund, 2)}],
      hkv: {kosten: '', verbrauchsanteil: '70', flaecheMieter: '', flaecheGesamt: '', gesamtVerbrauch: ''}
    };
  };
  const zustand = (m, zaehler) => {
    let st = lies(keyMedium(m));
    if (st && st.v === 2) { // Umstellung: Grundgebühr war Gesamtbetrag des Gebäudes, jetzt direkt Betrag der Mietwohnung
      const a = zahl(st.anteilGrund) / 100;
      st.perioden.forEach((pr) => { pr.grund = zahlTxt(zahl(pr.grund) * a, 2); });
      delete st.anteilGrund; st.v = 3;
    }
    if (!st || st.v !== 3) st = vorschlag(m, zaehler);
    st.zaehler = st.zaehler.filter((n) => zaehler.some((x) => x.name === n));
    if (st.haupt !== SUMME && !zaehler.some((x) => x.name === st.haupt)) st.haupt = SUMME;
    return st;
  };

  /* ---------- Berechnung ---------- */
  const rechnen = (m, st, zaehler) => {
    const med = MEDIEN[m];
    const fehler = [], hinweise = [];
    if (!st.start || !st.ende || st.ende < st.start) return {fehler: ['Bitte einen gültigen Abrechnungszeitraum wählen.']};
    const tS = tag0(st.start), tE = tag0(plusTage(st.ende, 1));
    if (tE - tS > 366 * T) fehler.push('Der Abrechnungszeitraum darf höchstens 12 Monate umfassen (§ 556 Abs. 3 BGB).');
    const gewaehlt = zaehler.filter((z) => st.zaehler.includes(z.name));
    if (!gewaehlt.length) fehler.push('Bitte mindestens einen Zähler der Mietwohnung wählen.');
    const hkv = med.hkv && st.modus === 'hkv';
    const per = hkv ? [{von: st.start, bis: st.ende, preis: '0', grund: '0'}] : st.perioden.slice().sort((a, b) => (a.von || '').localeCompare(b.von || ''));
    if (!hkv) {
      if (per[0].von !== st.start) fehler.push('Der erste Tarifzeitraum muss am ' + datS(st.start) + ' beginnen.');
      if (per[per.length - 1].bis !== st.ende) fehler.push('Der letzte Tarifzeitraum muss am ' + datS(st.ende) + ' enden.');
      for (let i = 0; i < per.length; i++) {
        if (!per[i].von || !per[i].bis || per[i].bis < per[i].von) fehler.push('Tarifzeitraum ' + (i + 1) + ': Datum prüfen.');
        if (i && per[i].von !== plusTage(per[i - 1].bis, 1)) fehler.push('Tarifzeiträume ' + i + ' und ' + (i + 1) + ' schließen nicht lückenlos aneinander an.');
      }
    }
    const gesamtZaehler = st.haupt === SUMME ? zaehler : zaehler.filter((z) => z.name === st.haupt);
    if (fehler.length) return {fehler};

    const stand = (z, t) => {
      const w = wert(z.punkte, t);
      if (!w) return null;
      const segs = z.segmente && z.segmente.length ? z.segmente : [{versatz: 0, name: z.name, von: -Infinity, bis: Infinity}];
      let seg = segs.find((x) => x.von - T <= t && t <= x.bis + T);
      if (!seg) seg = t < segs[0].von ? segs[0] : t > segs[segs.length - 1].bis ? segs[segs.length - 1] : (segs.find((x) => x.von > t) || segs[segs.length - 1]);
      return Object.assign({}, w, {roh: (w.v - seg.versatz) * z.mengenFaktor, zaehler: seg.name});
    };
    const mengeZ = (z, a, b) => { const x = wert(z.punkte, a), y = wert(z.punkte, b); return x && y ? (y.v - x.v) * z.mengenFaktor : null; };
    for (const z of gewaehlt.concat(gesamtZaehler)) {
      if (z.punkte.length < 2) { fehler.push(z.name + ': zu wenige Ablesungen.'); continue; }
      for (const t of [tS, tE]) {
        const w = wert(z.punkte, t);
        if (w && w.art === 'hochgerechnet' && w.tage > 60 && gewaehlt.includes(z)) hinweise.push(z.name + ': Stand am ' + dat(t) + ' über ' + w.tage + ' Tage hochgerechnet – möglichst ablesen.');
      }
      for (let i = 1; i < (z.segmente || []).length; i++) {
        const a = z.segmente[i - 1], b = z.segmente[i];
        if (Math.min(b.von, tE) - Math.max(a.bis, tS) > T) hinweise.push(z.name + ': Zählerwechsel im Zeitraum (' + a.name + ' bis ' + dat(a.bis) + ', ' + b.name + ' ab ' + dat(b.von) + '). Verbrauch zwischen diesen Ablesungen ist nicht erfasst.');
      }
    }
    if (fehler.length) return {fehler};
    const uniq = (arr) => arr.filter((x, i) => arr.indexOf(x) === i);
    hinweise.splice(0, hinweise.length, ...uniq(hinweise));

    const zeilen = [];
    for (const pr of per) {
      const a = tag0(pr.von), b = tag0(plusTage(pr.bis, 1));
      const tage = Math.round((b - a) / T);
      const mMieter = gewaehlt.reduce((s, z) => s + mengeZ(z, a, b), 0);
      const mGesamt = hkv ? gesamtZaehler.reduce((s, z) => s + mengeZ(z, a, b), 0) : 0;
      const preis = zahl(pr.preis) * med.faktorPreis;
      const grundMonat = zahl(pr.grund);
      const arbeit = mMieter * preis, grund = grundMonat * 12 / 365 * tage;
      zeilen.push({von: pr.von, bis: pr.bis, tage, mMieter, mGesamt, preis, preisTxt: pr.preis, grundMonat, arbeit, grund});
    }
    const sum = (k) => zeilen.reduce((s, z) => s + z[k], 0);
    const mMieter = sum('mMieter'), mGesamt = sum('mGesamt');
    if (hkv && mMieter > mGesamt + 1e-6) hinweise.push('Der Verbrauch der Mietwohnung ist größer als der Gesamtverbrauch – Auswahl des Gesamtzählers prüfen.');
    let anteil, hkvDaten = null;
    if (hkv) {
      const K = zahl(st.hkv.kosten), v = zahl(st.hkv.verbrauchsanteil) / 100;
      const fM = zahl(st.hkv.flaecheMieter), fG = zahl(st.hkv.flaecheGesamt);
      const mG = zahl(st.hkv.gesamtVerbrauch) || mGesamt;
      if (!K) fehler.push('Bitte die Gesamtkosten für ' + med.titel + ' im Abrechnungszeitraum eintragen.');
      if (v < 0.5 || v > 0.7) fehler.push('Verbrauchsanteil nach Heizkostenverordnung: 50 bis 70 % (§§ 7, 8 HeizkostenV).');
      if (!fM || !fG || fM > fG) fehler.push('Bitte Wohnfläche der Mietwohnung und Gesamtwohnfläche angeben.');
      if (!mG) fehler.push('Gesamtverbrauch ist 0 – bitte prüfen oder eintragen.');
      if (fehler.length) return {fehler};
      const verbr = K * v * (mMieter / mG), flaeche = K * (1 - v) * (fM / fG);
      hkvDaten = {K, v, fM, fG, mG, verbr, flaeche};
      anteil = verbr + flaeche;
    } else {
      anteil = sum('arbeit') + sum('grund');
    }
    anteil = Math.round(anteil * 100) / 100;
    const voraus = zahl(st.voraus);
    const staende = [];
    const bereich = (z, mieter) => {
      const segs = z.segmente && z.segmente.length ? z.segmente : [{name: z.name, nummer: z.nummer || '', von: -Infinity, bis: Infinity, versatz: 0}];
      const teile = segs.map((sg, i) => ({sg, a: Math.max(tS, i ? sg.von : -Infinity), b: Math.min(tE, i < segs.length - 1 ? sg.bis : Infinity)})).filter((x) => x.b > x.a);
      for (const {sg, a, b} of teile) {
        const sa = stand(z, a), sb = stand(z, b);
        const roh = (x) => Object.assign({}, x, {roh: (wert(z.punkte, x === sa ? a : b).v - sg.versatz) * z.mengenFaktor});
        staende.push({nummer: sg.nummer || '', name: sg.name, mieter, anfangT: a, endeT: b, endeTxt: b === tE ? datS(st.ende) : dat(b), anfang: roh(sa), ende: roh(sb), menge: mengeZ(z, a, b), faktor: z.mengenFaktor});
      }
    };
    gewaehlt.forEach((z) => bereich(z, true));
    if (hkv) gesamtZaehler.filter((z) => !gewaehlt.includes(z)).forEach((z) => bereich(z, false));
    return {med, m, st, zeilen, gewaehlt, gesamtZaehler, mMieter, mGesamt, hkv: hkvDaten, anteil, voraus, saldo: Math.round((anteil - voraus) * 100) / 100,
      arbeit: sum('arbeit'), grund: sum('grund'), staende, hinweise};
  };

  /* ---------- Tabellen (Bildschirm + Brief) ---------- */
  const tabelle = (kopf, zeilen, cls) => {
    const t = mk('table', 'ewh-table abr-tab' + (cls ? ' ' + cls : ''));
    const h = mk('tr'); kopf.forEach(([txt, num]) => h.append(mk('th', num ? 'ewh-num' : '', txt)));
    const th = mk('thead'); th.append(h); t.append(th);
    const tb = mk('tbody');
    for (const z of zeilen) {
      const tr = mk('tr', z.cls || '');
      z.zellen.forEach((c, i) => { const td = mk('td', kopf[i] && kopf[i][1] ? 'ewh-num' : ''); if (c instanceof Node) td.append(c); else td.textContent = c; tr.append(td); });
      tb.append(tr);
    }
    t.append(tb);
    const w = mk('div', 'ewh-tablewrap'); w.append(t); return w;
  };
  const artTxt = (w) => !w ? '–' : w.art === 'abgelesen' ? 'abgelesen' : w.art === 'interpoliert' ? 'interpoliert' : 'geschätzt';
  
  const abschnitt = (r, nr, brief) => {
    const med = r.med, st = r.st;
    const box = mk('section', 'abr-abschnitt');
    box.append(mk(brief ? 'h3' : 'h4', '', (nr ? nr + '. ' : '') + med.titel));
    box.append(mk('p', 'abr-meta', 'Abrechnungszeitraum ' + datS(st.start) + ' – ' + datS(st.ende) + ' · Zähler-Nr. ' + r.staende.filter((x) => x.mieter).map((x) => x.nummer || '–').join(', ')));
    if (r.hkv) {
      const h = r.hkv;
      box.append(mk('p', 'abr-sub', 'a) Gesamtkosten des Gebäudes'));
      box.append(tabelle([['Kostenart'], ['Betrag', 1]], [
        {zellen: ['Kosten ' + med.titel + ' im Abrechnungszeitraum', eur(h.K)]},
        {zellen: ['davon ' + f1(h.v * 100) + ' % verbrauchsabhängig', eur(h.K * h.v)]},
        {zellen: ['davon ' + f1((1 - h.v) * 100) + ' % nach Wohnfläche (Grundkosten)', eur(h.K * (1 - h.v))]}
      ]));
      box.append(mk('p', 'abr-sub', 'b) Verteilerschlüssel und Ihr Anteil'));
      box.append(tabelle([['Umlage'], ['Gesamt', 1], ['Ihr Anteil', 1], ['Betrag', 1]], [
        {zellen: ['Verbrauch (Zähler)', menge(h.mG, med.einheit), menge(r.mMieter, med.einheit), eur(h.verbr)]},
        {zellen: ['Wohnfläche', f2(h.fG) + ' m²', f2(h.fM) + ' m²', eur(h.flaeche)]},
        {cls: 'ewh-summe', zellen: ['Ihr Kostenanteil', '', '', eur(r.anteil)]}
      ]));
    } else {
      box.append(mk('p', 'abr-sub', 'a) Kosten nach Verbrauch der Mietwohnung'));
      box.append(tabelle([['Zeitraum / Tarif'], ['Verbrauch', 1], ['Betrag', 1]], r.zeilen.map((z) => {
        const c = mk('div'); c.append(mk('div', '', datS(z.von) + ' – ' + datS(z.bis) + ' (' + z.tage + ' Tage)'),
          mk('div', 'abr-d', 'Arbeitspreis ' + (z.preisTxt || '0') + ' ' + med.preisEinheit + ' × ' + menge(z.mMieter, med.einheit) + ' = ' + eur(z.arbeit)),
          mk('div', 'abr-d', 'Grundgebühr ' + f2(z.grundMonat) + ' €/Monat × 12 ÷ 365 × ' + z.tage + ' Tage = ' + eur(z.grund)));
        return {zellen: [c, menge(z.mMieter, med.einheit), eur(z.arbeit + z.grund)]};
      }).concat([{cls: 'ewh-summe', zellen: [(() => { const d = mk('div'); d.append(mk('div', '', 'Ihre Kosten'), mk('div', 'abr-d', 'Verbrauch ' + eur(r.arbeit) + ' + Grundgebühr ' + eur(r.grund))); return d; })(), menge(r.mMieter, med.einheit), eur(r.anteil)]}])));
      box.append(mk('p', 'abr-d', 'Abrechnung nach dem gemessenen Verbrauch des Zählers der Mietwohnung zu den vereinbarten Preisen.'));
    }
    box.append(tabelle([['Abrechnung'], ['Betrag', 1]], [
      {zellen: ['Ihr Kostenanteil', eur(r.anteil)]},
      {zellen: ['abzüglich Ihrer Vorauszahlungen', '− ' + eur(r.voraus)]},
      {cls: 'ewh-saldozeile', zellen: [r.saldo >= 0 ? 'Nachzahlung' : 'Guthaben', eur(Math.abs(r.saldo))]}
    ]));
    box.append(mk('p', 'abr-sub', (r.hkv ? 'c' : 'b') + ') Zählerstände'));
    const fz = (s, x) => { const d = mk('span'); d.append((s.faktor === 1 ? f1(x.roh) : f3(x.roh)) + ' '); d.append(mk('span', 'abr-d', artTxt(x))); return d; };
    box.append(tabelle([['Zähler-Nr.'], ['Von', 1], ['Stand', 1], ['Bis', 1], ['Stand', 1], ['Verbrauch', 1]],
      r.staende.map((s) => ({zellen: [(() => { const d = mk('div'); d.append(mk('div', '', s.nummer || '(ohne Nr.)'), mk('div', 'abr-d', s.mieter ? (s.nummer ? '' : s.name) : 'Gesamtzähler' + (s.nummer ? '' : ' ' + s.name))); return d; })(),
        dat(s.anfangT), fz(s, s.anfang), s.endeTxt, fz(s, s.ende), menge(s.menge, med.einheit)]}))));
    if (r.staende.some((s) => s.mieter && !s.nummer)) box.append(mk('p', 'abr-warn', 'Zählernummer fehlt – bitte in EWH+ beim Zähler die „Zählernummer“ eintragen.'));
    const noten = [];
    const alle = r.staende.flatMap((s) => [s.anfang, s.ende]);
    if (alle.some((w) => w.art === 'interpoliert')) noten.push('„interpoliert“: Stand zum Stichtag linear aus den Ablesungen davor und danach berechnet.');
    if (alle.some((w) => w.art === 'geschätzt' || w.art === 'hochgerechnet')) noten.push('„geschätzt“: Für den Stichtag lag keine Ablesung vor; der Stand wurde aus dem durchschnittlichen Tagesverbrauch der vorangegangenen bzw. folgenden mindestens ' + ABR_SCHAETZ_BASIS_TAGE + ' Tage hochgerechnet.');
    if (r.gewaehlt.some((z) => z.segmente && z.segmente.length > 1)) noten.push('Bei Zählerwechsel: Verbrauch = alter Zähler bis Ausbau + neuer Zähler ab Einbau.');
    noten.push('Alle Beträge brutto (inkl. gesetzlicher Umsatzsteuer).');
    for (const n of noten) box.append(mk('p', 'abr-d', n));
    if (!brief) for (const h of r.hinweise) box.append(mk('p', 'abr-warn', h));
    return box;
  };

  /* ---------- Brief für den PDF-Export ---------- */
  const brief = () => {
    const ergebnisse = [];
    const probleme = [];
    for (const m of REIHENFOLGE.filter((x) => stamm.medien.includes(x))) {
      const zaehler = zaehlerFuer(m);
      if (!zaehler.length) { probleme.push(MEDIEN[m].titel + ': kein Zähler vorhanden.'); continue; }
      const r = rechnen(m, zustand(m, zaehler), zaehler);
      if (r.fehler) probleme.push(MEDIEN[m].titel + ': ' + r.fehler.join(' ')); else ergebnisse.push(r);
    }
    const fehlend = [];
    if (!stamm.vermieter.trim()) fehlend.push('Name Vermieter');
    if (!stamm.vermieterAnschrift.trim()) fehlend.push('Anschrift Vermieter');
    if (!stamm.mieter.trim()) fehlend.push('Name Mieter');
    if (!stamm.mieterAnschrift.trim()) fehlend.push('Anschrift Mieter');
    if (!stamm.objekt.trim()) fehlend.push('Mietobjekt');
    if (fehlend.length) probleme.push('Bitte ausfüllen: ' + fehlend.join(', ') + '.');
    if (!ergebnisse.length && !probleme.length) probleme.push('Bitte mindestens ein Medium für die Abrechnung auswählen.');
    if (probleme.length) return {probleme};

    const b = mk('div', 'abr-brief');
    const datum = stamm.datum || iso(new Date());
    const absZeile = mk('div', 'abr-absender-zeile', [stamm.vermieter, stamm.vermieterAnschrift.replace(/\n+/g, ', ')].filter(Boolean).join(' · '));
    const kopf = mk('div', 'abr-briefkopf');
    const an = mk('div', 'abr-anschrift'); an.append(absZeile, mk('div', 'abr-adr', stamm.mieter + '\n' + stamm.mieterAnschrift));
    const rechts = mk('div', 'abr-rechts'); rechts.append(mk('div', 'abr-adr', stamm.vermieter + '\n' + stamm.vermieterAnschrift), mk('div', 'abr-datum', (stamm.ort ? stamm.ort + ', ' : '') + datS(datum)));
    kopf.append(an, rechts);
    b.append(kopf);
    const vonMin = ergebnisse.map((r) => r.st.start).sort()[0], bisMax = ergebnisse.map((r) => r.st.ende).sort().pop();
    b.append(mk('h2', 'abr-betreff', 'Verbrauchskostenabrechnung für den Zeitraum ' + datS(vonMin) + ' bis ' + datS(bisMax)));
    b.append(mk('p', 'abr-objekt', 'Mietobjekt: ' + stamm.objekt));
    b.append(mk('p', '', 'Guten Tag ' + stamm.mieter.trim() + ','));
    b.append(mk('p', '', 'hiermit rechne ich die Verbrauchskosten (' + ergebnisse.map((r) => r.med.titel).join(', ') + ') für den oben genannten Zeitraum ab. Grundlage ist der gemessene Verbrauch der Zähler Ihrer Wohnung; Preise, Berechnung und der Abzug Ihrer Vorauszahlungen sind nachfolgend aufgeführt.'));
    ergebnisse.forEach((r, i) => b.append(abschnitt(r, i + 1, true)));

    const gesamt = Math.round(ergebnisse.reduce((s, r) => s + r.saldo, 0) * 100) / 100;
    const zus = mk('section', 'abr-abschnitt');
    zus.append(mk('h3', '', (ergebnisse.length + 1) + '. Zusammenfassung'));
    zus.append(tabelle([['Position'], ['Kostenanteil', 1], ['Vorauszahlungen', 1], ['Saldo', 1]],
      ergebnisse.map((r) => ({zellen: [r.med.titel, eur(r.anteil), eur(r.voraus), (r.saldo >= 0 ? '' : '− ') + eur(Math.abs(r.saldo))]}))
        .concat([{cls: 'ewh-saldozeile', zellen: [gesamt >= 0 ? 'Nachzahlung gesamt' : 'Guthaben gesamt', eur(ergebnisse.reduce((s, r) => s + r.anteil, 0)), eur(ergebnisse.reduce((s, r) => s + r.voraus, 0)), eur(Math.abs(gesamt))]}])));
    b.append(zus);
    const frist = plusTage(datum, Math.max(0, Math.round(zahl(stamm.ziel))) || 30);
    if (gesamt > 0) b.append(mk('p', '', 'Bitte überweisen Sie den Nachzahlungsbetrag von ' + eur(gesamt) + ' bis zum ' + datS(frist) + (stamm.iban.trim() ? ' auf folgendes Konto: ' + stamm.iban.trim() : '') + '.'));
    else if (gesamt < 0) b.append(mk('p', '', 'Das Guthaben von ' + eur(-gesamt) + ' erstatte ich Ihnen bis zum ' + datS(frist) + '.'));
    else b.append(mk('p', '', 'Ihre Vorauszahlungen decken die Kosten genau; es ergibt sich keine Nachzahlung.'));
    b.append(mk('p', '', 'Die Abrechnungsunterlagen (Rechnungen der Versorger und Ableseprotokolle) können Sie nach vorheriger Terminvereinbarung bei mir einsehen. Einwendungen gegen diese Abrechnung teilen Sie mir bitte spätestens bis zum Ablauf des zwölften Monats nach Zugang mit (§ 556 Abs. 3 Satz 5 BGB).'));
    b.append(mk('p', '', 'Mit freundlichen Grüßen'));
    b.append(mk('div', 'abr-unterschrift', stamm.vermieter));
    return {brief: b, ergebnisse};
  };

  /* ---------- Stammdaten + Export ---------- */
  const feld = (label, typ, wert, onch, cls) => {
    const l = mk('label', 'abr-in' + (cls ? ' ' + cls : ''));
    l.append(mk('span', '', label));
    const i = typ === 'textarea' ? mk('textarea') : mk('input');
    if (typ !== 'textarea') i.type = typ === 'zahl' ? 'text' : typ;
    if (typ === 'zahl') i.inputMode = 'decimal';
    if (typ === 'textarea') i.rows = 3;
    i.value = wert || '';
    i.addEventListener('change', () => onch(i.value, i));
    l.append(i); return l;
  };
  dash.draw('abr-stamm', (box) => {
    const sig = dash.data('reihen').status;
    if (box._sig === sig) return; box._sig = sig;
    box.replaceChildren();
    const d = mk('details', 'abr-feld abr-stamm'); d.open = !stamm.vermieter;
    d.append(mk('summary', '', 'Vermieter, Mieter & PDF-Export'));
    const g = mk('div', 'abr-reihe');
    g.append(
      feld('Vermieter (Name)', 'text', stamm.vermieter, (v) => { stamm.vermieter = v; merkeStamm(); }),
      feld('Anschrift Vermieter', 'textarea', stamm.vermieterAnschrift, (v) => { stamm.vermieterAnschrift = v; merkeStamm(); }, 'abr-breit'),
      feld('Mieter (Name)', 'text', stamm.mieter, (v) => { stamm.mieter = v; merkeStamm(); }),
      feld('Anschrift Mieter', 'textarea', stamm.mieterAnschrift, (v) => { stamm.mieterAnschrift = v; merkeStamm(); }, 'abr-breit'),
      feld('Mietobjekt (Anschrift, Lage der Wohnung)', 'text', stamm.objekt, (v) => { stamm.objekt = v; merkeStamm(); }, 'abr-breit'),
      feld('Bankverbindung (IBAN)', 'text', stamm.iban, (v) => { stamm.iban = v; merkeStamm(); }, 'abr-breit'),
      feld('Zahlungsziel (Tage)', 'zahl', stamm.ziel, (v) => { stamm.ziel = v; merkeStamm(); }),
      feld('Ort', 'text', stamm.ort, (v) => { stamm.ort = v; merkeStamm(); }),
      feld('Datum der Abrechnung', 'date', stamm.datum, (v) => { stamm.datum = v; merkeStamm(); })
    );
    d.append(g);
    const med = mk('div', 'abr-reihe'); med.append(mk('span', 'abr-d', 'In die Abrechnung aufnehmen:'));
    for (const m of REIHENFOLGE) {
      const l = mk('label', 'abr-check'); const c = mk('input'); c.type = 'checkbox'; c.checked = stamm.medien.includes(m);
      c.addEventListener('change', () => { stamm.medien = REIHENFOLGE.filter((x) => x === m ? c.checked : stamm.medien.includes(x)); merkeStamm(); });
      l.append(c, ' ' + MEDIEN[m].titel); med.append(l);
    }
    d.append(med);
    const meld = mk('div', 'abr-meldung');
    const knopf = mk('button', 'abr-druck', 'PDF erstellen (Drucken → „Als PDF speichern“)'); knopf.type = 'button';
    knopf.addEventListener('click', () => {
      const r = brief();
      meld.replaceChildren();
      if (r.probleme) { r.probleme.forEach((p) => meld.append(mk('p', 'abr-fehler', p))); return; }
      const frist = (x) => plusMonate(x.st.ende, 12);
      const heute = stamm.datum || iso(new Date());
      r.ergebnisse.forEach((x) => { if (heute > frist(x)) meld.append(mk('p', 'abr-warn', x.med.titel + ': Abrechnungsfrist (12 Monate nach Ende des Zeitraums, § 556 Abs. 3 BGB) ist abgelaufen – eine Nachzahlung kann nicht mehr verlangt werden, ein Guthaben ist trotzdem auszuzahlen.')); });
      let ziel = document.getElementById('abr-druckbereich');
      if (!ziel) { ziel = mk('div'); ziel.id = 'abr-druckbereich'; document.body.append(ziel); }
      ziel.replaceChildren(r.brief);
      document.body.classList.add('druck-abrechnung');
      const alt = document.title;
      document.title = 'Abrechnung ' + (stamm.mieter || 'Mietwohnung') + ' ' + r.ergebnisse.map((x) => x.st.start.slice(0, 4)).filter((y, i, a) => a.indexOf(y) === i).join('-');
      const zurueck = () => { document.body.classList.remove('druck-abrechnung'); document.title = alt; window.removeEventListener('afterprint', zurueck); };
      window.addEventListener('afterprint', zurueck);
      setTimeout(() => window.print(), 80);
    });
    d.append(knopf, meld);
    d.append(mk('p', 'abr-d', 'Hinweis: Die Abrechnung enthält Zählernummern, Zählerstände, Preise, Berechnung und Abzug der Vorauszahlungen. Ob die Umlage zulässig ist, richtet sich nach Ihrem Mietvertrag – keine Rechtsberatung.'));
    box.append(d);
  });

  /* ---------- Formular je Medium ---------- */
  const ergebnisZeichnen = (box, m, st, zaehler) => {
    const out = box.querySelector('.abr-ergebnis');
    out.replaceChildren();
    const r = rechnen(m, st, zaehler);
    if (r.fehler) { for (const t of r.fehler) out.append(mk('p', 'abr-fehler', t)); return; }
    out.append(mk('h3', '', 'Vorschau'));
    out.append(abschnitt(r, 0, false));
  };

  const formular = (box, m) => {
    const med = MEDIEN[m];
    const zaehler = zaehlerFuer(m);
    box.replaceChildren();
    if (dash.data('reihen').status !== 'ok') { box.append(mk('p', 'ewh-empty', 'Bitte zuerst Haus.json laden.')); return; }
    if (!zaehler.length) {
      box.append(mk('p', 'ewh-empty', 'Für ' + med.titel + ' gibt es in EWH+ noch keinen passenden Zähler. Lege dort einen Zähler an (z. B. Wärmemengenzähler der Mietwohnung) und lade die Datei neu.'));
      return;
    }
    let st = zustand(m, zaehler);
    const merke = () => { schreib(keyMedium(m), st); ergebnisZeichnen(box, m, st, zaehler); };
    const neu = () => { schreib(keyMedium(m), st); formular(box, m); };
    const form = mk('div', 'abr-form');

    const fz = mk('fieldset', 'abr-feld'); fz.append(mk('legend', '', 'Zähler der Mietwohnung'));
    for (const x of zaehler) {
      const l = mk('label', 'abr-check'); const c = mk('input'); c.type = 'checkbox'; c.checked = st.zaehler.includes(x.name);
      c.addEventListener('change', () => { st.zaehler = zaehler.filter((y) => y === x ? c.checked : st.zaehler.includes(y.name)).map((y) => y.name); merke(); });
      l.append(c, ' ' + x.name + (x.untertitel ? ' · ' + x.untertitel : '')); fz.append(l);
    }
    if (med.hkv && st.modus === 'hkv') {
    const hl = mk('label', 'abr-in'); hl.append(mk('span', '', 'Gesamtverbrauch des Gebäudes aus'));
    const hs = mk('select'); hs.append(new Option('Summe aller ' + med.titel + '-Zähler', SUMME), ...zaehler.map((x) => new Option(x.name, x.name)));
    hs.value = st.haupt; hs.addEventListener('change', () => { st.haupt = hs.value; merke(); }); hl.append(hs); fz.append(hl);
    }
    form.append(fz);

    const fzr = mk('fieldset', 'abr-feld abr-reihe'); fzr.append(mk('legend', '', 'Abrechnungszeitraum'));
    fzr.append(
      feld('Von', 'date', st.start, (v) => { st.start = v; st.perioden[0].von = v; neu(); }),
      feld('Bis', 'date', st.ende, (v) => { st.ende = v; st.perioden[st.perioden.length - 1].bis = v; neu(); }),
      feld('Vorauszahlungen des Mieters (€ gesamt)', 'zahl', st.voraus, (v) => { st.voraus = v; merke(); }, 'abr-breit'));
    form.append(fzr);

    if (med.hkv) {
      const fm = mk('fieldset', 'abr-feld'); fm.append(mk('legend', '', 'Abrechnungsart'));
      const ml = mk('label', 'abr-in'); ml.append(mk('span', '', 'Verteilung'));
      const ms = mk('select'); ms.append(new Option('Verbrauch × Preis (vertragliche Vereinbarung)', 'tarif'), new Option('Heizkostenverordnung (Verbrauch + Fläche)', 'hkv'));
      ms.value = st.modus; ms.addEventListener('change', () => { st.modus = ms.value; neu(); }); ml.append(ms); fm.append(ml);
      fm.append(mk('p', 'abr-tipp', 'Die Heizkostenverordnung gilt nicht für Häuser mit höchstens zwei Wohnungen, von denen der Vermieter eine selbst bewohnt (§ 2 HeizkostenV) – dann gilt die Vereinbarung im Mietvertrag.'));
      form.append(fm);
    }

    if (med.hkv && st.modus === 'hkv') {
      const fh = mk('fieldset', 'abr-feld abr-reihe'); fh.append(mk('legend', '', 'Kosten und Verteilung (HeizkostenV)'));
      fh.append(
        feld('Gesamtkosten ' + med.titel + ' im Zeitraum (€)', 'zahl', st.hkv.kosten, (v) => { st.hkv.kosten = v; merke(); }, 'abr-breit'),
        feld('Verbrauchsanteil (50–70 %)', 'zahl', st.hkv.verbrauchsanteil, (v) => { st.hkv.verbrauchsanteil = v; merke(); }),
        feld('Wohnfläche Mietwohnung (m²)', 'zahl', st.hkv.flaecheMieter, (v) => { st.hkv.flaecheMieter = v; merke(); }),
        feld('Gesamtwohnfläche (m²)', 'zahl', st.hkv.flaecheGesamt, (v) => { st.hkv.flaecheGesamt = v; merke(); }),
        feld('Gesamtverbrauch (leer = aus Zählern)', 'zahl', st.hkv.gesamtVerbrauch, (v) => { st.hkv.gesamtVerbrauch = v; merke(); }));
      form.append(fh);
    } else {
      const ft = mk('fieldset', 'abr-feld'); ft.append(mk('legend', '', 'Tarifzeiträume (Preise brutto)'));
      st.perioden.forEach((pr, i) => {
        const zeile = mk('div', 'abr-reihe abr-periode');
        zeile.append(mk('span', 'abr-nr', String(i + 1)),
          feld('Von', 'date', pr.von, (v) => { pr.von = v; if (i === 0) st.start = v; else st.perioden[i - 1].bis = plusTage(v, -1); neu(); }),
          feld('Bis', 'date', pr.bis, (v) => { pr.bis = v; if (i === st.perioden.length - 1) st.ende = v; else st.perioden[i + 1].von = plusTage(v, 1); neu(); }),
          feld('Arbeitspreis (' + med.preisEinheit + ')', 'zahl', pr.preis, (v) => { pr.preis = v; merke(); }),
          feld('Grundgebühr Mietwohnung (€/Monat)', 'zahl', pr.grund, (v) => { pr.grund = v; merke(); }));
        if (st.perioden.length > 1) {
          const x = mk('button', 'abr-x', '✕'); x.type = 'button'; x.setAttribute('aria-label', 'Tarifzeitraum ' + (i + 1) + ' entfernen');
          x.addEventListener('click', () => { if (i > 0) st.perioden[i - 1].bis = pr.bis; else st.perioden[1].von = pr.von; st.perioden.splice(i, 1); neu(); });
          zeile.append(x);
        }
        ft.append(zeile);
      });
      const plus = mk('button', 'abr-plus', '+ Tarifzeitraum (Tarifwechsel)'); plus.type = 'button';
      plus.addEventListener('click', () => {
        const l = st.perioden[st.perioden.length - 1];
        const a = tag0(l.von), b = tag0(l.bis);
        const mitte = iso(new Date(a + Math.floor((b - a) / T / 2) * T));
        st.perioden.push({von: plusTage(mitte, 1), bis: l.bis, preis: l.preis, grund: l.grund});
        l.bis = mitte; neu();
      });
      ft.append(plus, mk('p', 'abr-tipp', 'Beim Tarifwechsel das Ende des ersten Zeitraums auf den letzten Tag des alten Tarifs setzen – der nächste beginnt automatisch am Folgetag.'));
      form.append(ft);
    }
    const reset = mk('button', 'abr-reset', 'Eingaben zurücksetzen'); reset.type = 'button';
    reset.addEventListener('click', () => { localStorage.removeItem(keyMedium(m)); st = vorschlag(m, zaehler); neu(); });
    form.append(reset);
    box.append(form, mk('div', 'abr-ergebnis'));
    ergebnisZeichnen(box, m, st, zaehler);
  };

  dash.draw('abrechnung', (box) => {
    const z = dash.data('reihen');
    const sig = z.status + ':' + (z.status === 'ok' ? z.data.map((x) => x.letzteAblesung).join() : '');
    if (box._sig === sig) return; // nur bei neuen Daten neu aufbauen (Eingaben bleiben erhalten)
    box._sig = sig;
    formular(box, box.dataset.medium);
  });
})();
