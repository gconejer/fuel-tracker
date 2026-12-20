# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Project overview

Fuel Tracker is a vanilla JS PWA for tracking vehicle fuel consumption. No framework, no build step, no package manager. The entire app is four files: `fuel-tracker.html`, `app.js`, `styles.css`, and `sw.js`.

Live at: https://gconejer.github.io/fuel-tracker/fuel-tracker.html  
Deployed via: GitHub Pages from the `main` branch (push = deploy).

## Development

Open `fuel-tracker.html` directly in a browser — no server needed. For PWA features (Service Worker, offline), serve over HTTP:

```bash
python3 -m http.server 8080
# then open http://localhost:8080/fuel-tracker.html
```

No linter, no test suite, no build process.

## Architecture

All logic lives in `app.js`. Key concepts:

**Data model** — Each refuel entry stored in `localStorage` (key: `fuelTrackerItems`) as a JSON array:
```js
{ id, fecha, km, litros, consumo, precio, coste, lleno }
```
- `consumo` (l/100km) is calculated from the **previous** entry's `litros` and the km difference — not from the current entry's litros.
- `lleno` (boolean) flags whether the tank was filled to the top. Old entries without this field default to `true`.
- `consumo` is always `null` on the first entry (no previous reference point).

**Consumption calculation logic** — This is the core invariant:
```
consumo[i] = (data[i-1].litros * 100) / (data[i].km - data[i-1].km)
```
The display shows **global average** (`getGlobalAverage`): sum of all litros / total km span × 100. This is more reliable than per-segment consumption when tank fill level varies.

**`recalculateConsumptions(data)`** — Must be called any time the order or values of entries change (edit, delete, import). It recomputes all `consumo` values in sequence.

**Screen navigation** — Three screens toggle via `.active` CSS class: `#mainScreen`, `#settingsScreen`, `#helpScreen`. No routing library.

**Service Worker** (`sw.js`) — Network-first strategy with cache fallback. Cache name is versioned (`fuel-tracker-vN`); bump the version number when deploying changes that must invalidate the cache.

## Key behaviours to preserve

- The km field updates the consumption display in real-time (projected global average).
- Editing or deleting any entry triggers a full `recalculateConsumptions` pass.
- The orange "Último repostaje parcial" dot appears only when the last entry has `lleno === false` (explicit false, not undefined).
- CSV export/import uses the fixed column order: `Fecha,Km,Litros,Consumo(l/100km)` — the parser in `parseCSV` depends on positional columns.
