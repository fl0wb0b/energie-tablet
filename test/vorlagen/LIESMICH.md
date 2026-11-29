# Testvorlagen

Aufgezeichnet von der Projektleitung am 29.11.2026 (nur lesend), Zeitpunkt in `zeit.json` (`evcc_abend_ms`).

- `evcc_abend.json`: echte Antwort von evcc `/api/state`, auf die im Entwurf genannten Felder gekürzt; Zahlen gerundet; Vorhersagen auf −1 h bis +36 h beschnitten. Keine Einstellungen von evcc.
- `evcc_mittag.json`: aus `evcc_abend.json` abgeleitet, Momentwerte **erdacht** (PV 6200, Haus 900, Netz 0, Akku −1900 bei 68 %, „Panasonic Leisha“ 1100, „EV Charger“ 2300 lädt das Model 3 mit 52 % und 210 km, übrige Ladepunkte 0). Vorhersagen und Plan wie am Abend.
- `wpapp.json`: echte Antwort der WP-App `/api/v1/zustand`, gekürzt auf Räume und Außentemperatur. `wetter.temp.t` (ms) ist nachträglich auf `evcc_abend_ms` aus `zeit.json` minus 540 000 (9 min) gesetzt, damit die Außentemperatur frisch ist (einzige Änderung an den aufgezeichneten Vorlagen). `frisch` ist für `ki_oben` bewusst auf `false` gesetzt, für die übrigen auf `true`.
- `proxy_full_charge.json`, `proxy_fahrzeug_a.json` (Model 3), `proxy_fahrzeug_b.json` (Model Y): **von Hand gebaut** nach dem Quelltext des EV-Proxys (der Container stand am 29.11.2026). Fahrgestellnummern sind erdacht (`TESTVIN…`). `charging_state` kennt `Disconnected`, `Stopped`, `Charging`, `Complete`.

In keiner Datei stehen Fahrgestellnummern, Adressen oder Zugangsdaten.
- `teslable_status.json`: echte Antwort von TeslaBtle (TeslaBleHttpProxy 2.5.0) `GET /api/proxy/1/status`, aufgezeichnet am 29.11.2026 gegen 18:45, gekürzt auf `vehicles[]` mit `vin`, `connected`, `sleep_status`, `sleep_status_at`, `charge_state.data` (`battery_level`, `battery_range` in Meilen, `charging_state`, `charge_limit_soc`) und `charge_state.updated_at`, dazu `now`. Die Fahrgestellnummern sind erdacht (`XXX3TESTVIN…`, `XXXYTESTVIN…`); nur die 4. Stelle (Modell: 3 bzw. Y) ist echt. Beide Autos schliefen; der Stand des Model 3 war vom selben Tag 13:49, der des Model Y vom 26.11. 22:24.
