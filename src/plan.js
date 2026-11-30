'use strict';
// Plan des Optimizers: formt die Antwort von evcc (/api/state) für die Anzeige um.
// Reine Funktion, kein Abruf. Alle Zeiten im Ergebnis in Stunden ab jetzt, 0…30.

const FENSTER_H = 30;
const H_MS = 3600000;
const LADE_MIN_W = 200;
const TIEF_MIN_PUNKTE = 5;
const TIEF_ANSTIEG = 1.0; // ab diesem Anstieg über das laufende Minimum ist das Tal zu Ende
const MAX_ALTER_MS = 3600000; // älter als eine Stunde (erste Zeit) gilt der Plan nicht mehr
const GUENSTIG_ANTEIL = 0.2;
const GUENSTIG_ABSTAND = 0.02;
const WOCHENTAGE = ['So', 'Mo', 'Di', 'Mi', 'Do', 'Fr', 'Sa'];

const runde = (x, stellen) => { const f = 10 ** stellen; return Math.round(x * f) / f; };
const stunden = (ms, jetztMs) => runde(Math.max(0, (ms - jetztMs) / H_MS), 3);
const zwei = (n) => String(n).padStart(2, '0');
const istReihe = (r, n) => Array.isArray(r) && r.length === n;

// Zusammenfassen aneinander anschließender [von, bis]-Bereiche
function fasseZusammen(bereiche) {
  const aus = [];
  for (const [von, bis] of bereiche) {
    const letzter = aus[aus.length - 1];
    if (letzter && von <= letzter[1]) letzter[1] = Math.max(letzter[1], bis);
    else aus.push([von, bis]);
  }
  return aus;
}

function uhrzeit(ms, jetztMs) {
  const d = new Date(ms);
  const heute = new Date(jetztMs);
  const gleicherTag = d.getFullYear() === heute.getFullYear() && d.getMonth() === heute.getMonth() && d.getDate() === heute.getDate();
  return `${gleicherTag ? '' : WOCHENTAGE[d.getDay()] + ' '}${zwei(d.getHours())}:${zwei(d.getMinutes())}`;
}

function baueMarken(jetztMs) {
  const marken = [];
  const d = new Date(jetztMs);
  d.setMinutes(0, 0, 0);
  let t = d.getTime();
  if (t < jetztMs) t += H_MS;
  for (; (t - jetztMs) / H_MS <= FENSTER_H; t += H_MS) {
    const z = new Date(t);
    if (z.getMinutes() !== 0 || z.getHours() % 6 !== 0) continue;
    marken.push([stunden(t, jetztMs), z.getHours() === 0 ? WOCHENTAGE[z.getDay()] : String(z.getHours())]);
  }
  return marken;
}

function baueGuenstig(forecast, jetztMs) {
  const roh = forecast && forecast.grid;
  if (!Array.isArray(roh)) return [];
  const eintraege = [];
  for (const e of roh) {
    if (!Array.isArray(e)) continue;
    const von = (Number(e[0]) * 1000 - jetztMs) / H_MS;
    const bis = (Number(e[1]) * 1000 - jetztMs) / H_MS;
    const preis = Number(e[2]);
    if (![von, bis, preis].every(Number.isFinite) || bis <= 0 || von >= FENSTER_H) continue;
    eintraege.push({ von: Math.max(0, von), bis: Math.min(FENSTER_H, bis), preis });
  }
  if (!eintraege.length) return [];
  eintraege.sort((a, b) => a.von - b.von);
  // Schleife statt Math.min/max(...): kein RangeError bei sehr langen Listen
  let min = Infinity;
  let max = -Infinity;
  for (const e of eintraege) { if (e.preis < min) min = e.preis; if (e.preis > max) max = e.preis; }
  if (max - min < GUENSTIG_ABSTAND) return [];
  const grenze = min + GUENSTIG_ANTEIL * (max - min);
  const eps = 1e-9;
  const treffer = eintraege
    .filter((e) => e.preis <= grenze + eps && e.preis <= max - GUENSTIG_ABSTAND + eps)
    .map((e) => [runde(e.von, 3), runde(e.bis, 3)]);
  return fasseZusammen(treffer);
}

function baueSonne(forecast, jetztMs) {
  const reihe = forecast && forecast.solar && forecast.solar.timeseries;
  if (!Array.isArray(reihe)) return [];
  const aus = [];
  for (const p of reihe) {
    if (!Array.isArray(p)) continue;
    const h = (Number(p[0]) * 1000 - jetztMs) / H_MS;
    const w = Number(p[1]);
    if (!Number.isFinite(h) || !Number.isFinite(w) || h < 0 || h > FENSTER_H) continue;
    aus.push([runde(h, 3), w]);
  }
  return aus;
}

function baue(antwortEvcc, jetztMs, autoNamen) {
  const a = antwortEvcc && typeof antwortEvcc === 'object' ? (antwortEvcc.result || antwortEvcc) : null;
  const evopt = a && a.evopt;
  const details = evopt && evopt.details;
  const zeiten = details && details.timestamp;
  if (!Array.isArray(zeiten) || !zeiten.length || !Number.isFinite(jetztMs)) return null;
  const ms = zeiten.map((z) => Date.parse(z));
  if (ms.some((x) => !Number.isFinite(x))) return null;
  for (let i = 1; i < ms.length; i++) if (ms[i] <= ms[i - 1]) return null;
  const n = ms.length;
  // Alter oder gescheiterter Plan: kein Plan
  const status = evopt.res && evopt.res.status;
  if (status !== undefined && status !== null && status !== 'Optimal') return null;
  if (jetztMs - ms[0] > MAX_ALTER_MS) return null;
  if (!(ms[n - 1] > jetztMs)) return null;

  const infos = Array.isArray(details.batteryDetails) ? details.batteryDetails : [];
  const reihen = evopt.res && Array.isArray(evopt.res.batteries) ? evopt.res.batteries : [];
  const iAkku = infos.findIndex((b) => b && b.type === 'battery');
  const iAuto = infos.findIndex((b) => b && b.type === 'vehicle');
  for (const i of [iAkku, iAuto]) {
    if (i < 0) continue;
    const r = reihen[i];
    if (!r || !istReihe(r.state_of_charge, n) || !istReihe(r.charging_power, n)) return null;
  }
  if (iAkku >= 0 && !(Number(infos[iAkku].capacity) > 0)) return null;

  // Schritte: i reicht von ms[i] bis ms[i+1], der letzte so lang wie der vorletzte
  const schritte = [];
  for (let i = 0; i < n; i++) {
    const von = ms[i];
    const bis = i + 1 < n ? ms[i + 1] : (n > 1 ? von + (ms[i] - ms[i - 1]) : von);
    if ((von - jetztMs) / H_MS < FENSTER_H && (bis - jetztMs) / H_MS > 0) schritte.push({ i, von, bis });
  }

  const soc = [];
  if (iAkku >= 0) {
    const kapWh = Number(infos[iAkku].capacity) * 1000;
    for (const s of schritte) soc.push([stunden(s.von, jetztMs), runde(reihen[iAkku].state_of_charge[s.i] / kapWh * 100, 1)]);
  }

  const ladeMs = []; // [von, bis] in ms, begrenzt auf das Fenster
  if (iAuto >= 0) {
    for (const s of schritte) {
      if (Number(reihen[iAuto].charging_power[s.i]) > LADE_MIN_W) {
        ladeMs.push([Math.max(s.von, jetztMs), Math.min(s.bis, jetztMs + FENSTER_H * H_MS)]);
      }
    }
  }
  const lade = fasseZusammen(ladeMs.map(([v, b]) => [stunden(v, jetztMs), stunden(b, jetztMs)]));
  const ladeStartMs = ladeMs.length ? ladeMs[0][0] : null;

  // Akku-Tief: erstes lokales Minimum (dem Verlauf folgen, laufendes Minimum merken, Ende des Tals bei mehr als
  // 1 Punkt darüber; bei Gleichstand der erste); zählt ab 5 Punkten unter dem Startwert
  let tief = null;
  if (soc.length) {
    let k = 0;
    for (let j = 1; j < soc.length; j++) {
      if (soc[j][1] < soc[k][1]) k = j;
      else if (soc[j][1] - soc[k][1] > TIEF_ANSTIEG + 1e-9) break;
    }
    if (soc[0][1] - soc[k][1] >= TIEF_MIN_PUNKTE - 1e-9) {
      tief = { ms: Math.max(schritte[k].von, jetztMs), n: Math.round(soc[k][1]) };
    }
  }

  const treffer = (autoNamen || []).find((name) => name && iAuto >= 0 && String(infos[iAuto].title || '').includes(name));
  const auto = treffer || 'Auto';
  let satz;
  if (tief && ladeStartMs !== null) satz = `Akku bis ${uhrzeit(tief.ms, jetztMs)} auf ${tief.n} %, ${auto} lädt ab ${uhrzeit(ladeStartMs, jetztMs)}`;
  else if (ladeStartMs !== null) satz = `${auto} lädt ab ${uhrzeit(ladeStartMs, jetztMs)}`;
  else if (tief) satz = `Akku am tiefsten um ${uhrzeit(tief.ms, jetztMs)} (${tief.n} %)`;
  else satz = 'Kein Ereignis in den nächsten Stunden';

  return {
    h: FENSTER_H,
    soc,
    sonne: baueSonne(a.forecast, jetztMs),
    guenstig: baueGuenstig(a.forecast, jetztMs),
    lade,
    marken: baueMarken(jetztMs),
    satz,
  };
}

module.exports = { baue, baueSonne, baueMarken };
