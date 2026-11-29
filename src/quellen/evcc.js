'use strict';
// Quelle evcc: formt die Antwort von /api/state in die Werte für die Anzeige um.
// Reine Funktion, kein Abruf. Vorzeichen wie in evcc (Netz + = Bezug, Akku + = Entladen).

const zahl = (x) => (typeof x === 'number' && Number.isFinite(x) ? x : null);
const istObjekt = (x) => x !== null && typeof x === 'object' && !Array.isArray(x);
const titelVon = (x) => (typeof x === 'string' ? x.trim() : '');

function lese(antwort, E) {
  let a = antwort;
  if (istObjekt(a) && istObjekt(a.result)) a = a.result;
  if (!istObjekt(a)) return null;
  if (!['pvPower', 'homePower', 'grid', 'battery', 'loadpoints'].some((k) => k in a)) return null;

  const cfg = (E && E.ladepunkte) || {};
  const wpTitel = titelVon(cfg.wp);
  const wallTitel = (Array.isArray(cfg.wallbox) ? cfg.wallbox : []).map(titelVon);
  const meldungen = [];

  const roh = Array.isArray(a.loadpoints) ? a.loadpoints.filter(istObjekt) : [];
  const ladepunkte = roh.map((l) => {
    const titel = titelVon(l.title);
    const w = zahl(l.chargePower);
    return {
      titel,
      w,
      fahrzeug: typeof l.vehicleTitle === 'string' ? l.vehicleTitle : '',
      soc: zahl(l.vehicleSoc),
      km: zahl(l.vehicleRange),
      laedt: w !== null && w > 100,
      verbunden: l.connected === true,
      auto: wallTitel.includes(titel),
    };
  });

  const fehlt = (t) => meldungen.push(`Ladepunkt „${t}“ nicht gefunden`);

  let wp = null;
  const wpLp = ladepunkte.find((l) => l.titel === wpTitel);
  if (wpLp) wp = wpLp.w;
  else fehlt(wpTitel);

  let wall = null;
  for (const t of wallTitel) {
    const treffer = ladepunkte.filter((l) => l.titel === t);
    if (!treffer.length) { fehlt(t); continue; }
    wall = (wall || 0) + treffer.reduce((s, l) => s + (l.w || 0), 0);
  }

  const homePower = zahl(a.homePower);
  let haus = null;
  if (homePower !== null) {
    const fremd = ladepunkte
      .filter((l) => l.titel !== wpTitel && !wallTitel.includes(l.titel))
      .reduce((s, l) => s + (l.w || 0), 0);
    haus = Math.max(0, homePower + fremd);
  }

  const bat = istObjekt(a.battery) ? a.battery : {};
  const tarif = zahl(a.tariffGrid);

  return {
    pv: zahl(a.pvPower),
    haus,
    netz: istObjekt(a.grid) ? zahl(a.grid.power) : null,
    akku: { w: zahl(bat.power), soc: zahl(bat.soc), kap_kwh: zahl(bat.capacity) },
    wp,
    wall,
    preis_ct: tarif === null ? null : Math.round(tarif * 1000) / 10,
    ladepunkte,
    meldungen,
  };
}

module.exports = { lese };
