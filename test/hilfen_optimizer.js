'use strict';
// Erdachte Pläne des Optimizers von evcc (evopt) für die Tests von src/optimizer.js und der Ansicht „Optimizer“.
const H = 3600000;
const JETZT = Date.UTC(2026, 10, 29, 18, 0); // So 29.11.2026 19:00 Ortszeit
const iso = (ms) => new Date(ms).toISOString().replace('.000Z', '+00:00');

// Plan aus Schritten [dauer s, pv W, verbrauch W, bezug W, einspeisung W, Bezugspreis €/Wh, Vergütung €/Wh, Akku Wh, Akku lädt W, Auto Wh, Auto lädt W]
function plan(schritte, { start = JETZT, status = 'Optimal', updated = start, kap = 10, autoKap = 60, ohneAuto = false } = {}) {
  const ts = []; let t = start;
  for (const s of schritte) { ts.push(iso(t)); t += s[0] * 1000; }
  const sp = (k) => schritte.map((s) => s[k]);
  const batterien = [{ charging_power: sp(8), discharging_power: schritte.map(() => 0), state_of_charge: sp(7) }];
  const details = [{ type: 'battery', title: 'Hausakku', capacity: kap }];
  if (!ohneAuto) {
    batterien.unshift({ charging_power: sp(10), discharging_power: schritte.map(() => 0), state_of_charge: sp(9) });
    details.unshift({ type: 'vehicle', title: 'Model 3', capacity: autoKap, planGoals: [{ time: iso(start + 10 * H), soc: 80 }] });
  }
  return {
    evopt: {
      updated: iso(updated),
      req: { strategy: { charging_strategy: 'charge_before_export', discharging_strategy: 'discharge_before_import' },
        time_series: { dt: sp(0), ft: sp(1), gt: sp(2), p_N: sp(5), p_E: sp(6) } },
      res: { status, grid_import: sp(3), grid_export: sp(4), batteries: batterien },
      details: { timestamp: ts, batteryDetails: details },
    },
  };
}
// Abend → Nacht (Akku sinkt) → Auto lädt nachts aus dem Netz → Morgen: Sonne deckt den Verbrauch → Mittag: Einspeisung
function abend() {
  const s = [];
  // 19:00–23:00 vier Stunden zu 3600 s: kein PV, Verbrauch 800, Akku entlädt 8000 → 2000 Wh
  for (let i = 0; i < 4; i++) s.push([3600, 0, 800, 0, 0, 0.0003, 0.00008, 8000 - i * 2000, 0, 30000, 0]);
  // 23:00–02:00: Akku leer (2000 Wh), Bezug 800, Auto lädt 01:00–02:00 mit 11000 W
  s.push([3600, 0, 800, 800, 0, 0.00025, 0.00008, 2000, 0, 30000, 0]);
  s.push([3600, 0, 800, 800, 0, 0.00022, 0.00008, 2000, 0, 30000, 0]);
  s.push([3600, 0, 800, 11800, 0, 0.0002, 0.00008, 2000, 0, 30000, 11000]);
  // 02:00–03:00 Akku lädt aus dem Netz (3000 W bei 0 PV)
  s.push([3600, 0, 800, 3800, 0, 0.00018, 0.00008, 2000, 3000, 41000, 0]);
  // 03:00–09:00 15-Minuten-Schritte (900 s) ohne Ereignis
  for (let i = 0; i < 24; i++) s.push([900, 0, 600, 600, 0, 0.0002, 0.00008, 5000, 0, 41000, 0]);
  // 09:00–10:00: PV 500 < 700 Verbrauch; 10:00–11:00 PV 1500 ≥ 700: Sonne deckt; 11:00–13:00 Einspeisung 2000
  s.push([3600, 500, 700, 200, 0, 0.00025, 0.00008, 5000, 0, 41000, 0]);
  s.push([3600, 1500, 700, 0, 0, 0.00025, 0.00008, 5000, 800, 41000, 0]);
  s.push([3600, 4000, 700, 0, 2000, 0.00025, 0.00008, 5800, 1300, 41000, 0]);
  s.push([3600, 4000, 700, 0, 2000, 0.00025, 0.00008, 7100, 1300, 41000, 0]);
  return s;
}

module.exports = { H, JETZT, iso, plan, abend };
