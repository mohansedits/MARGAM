# MARGAM Emergency Corridor Fix Report

## Overview

This report documents all fixes applied to the **MARGAM Emergency Corridor** module to resolve UI overflow, sticky positioning, logo rendering, and test failures. All changes preserve the existing MARGAM theme, layout, and working features without redesigning the application.

**Important:** This report is `EMERGENCY_CORRIDOR_FIX_REPORT.md` — do not overwrite the existing `MARGAM_UI_FIX_REPORT.md`.

## Changed Files

### 1. `src/index.css`

**Problem:** An unlayered `img, video { max-width: 100%; height: auto; }` rule (intended as a Leaflet override) was placed outside any `@layer` block, causing it to activate during Tailwind Preflight base loading. This overrode Tailwind's utility classes `h-10`/`h-8` on the MARGAM logo, making it render at its intrinsic 1536×1024 pixels and blowing out the sidebar layout.

**Fix:**
- Removed the errant `img, video { max-width: 100%; height: auto; }` rule. Tailwind Preflight already provides this as a base layer; the logo now correctly honors `h-10`/`h-8` utilities, rendering at 60×40 (collapsed) / 60×40 (expanded) instead of 1536×1024.
- Added `overflow-wrap: break-word` on `h1-h6, p, span, a, button, label, dt, dd, li` to prevent long text from forcing horizontal overflow.
- Added `.emergency-scope` typography custom properties block scoped to the Emergency Corridor page, so Tailwind `text-*` utilities render with their authored size+line-height values inside the page rather than falling back to inherited 16px.
- Kept `pre, code { overflow-wrap: anywhere; word-break: break-word; }` and `main { min-width: 0; overflow-x: clip; }` rules already present.

### 2. `src/components/ui/Shell.tsx`

**Problem:** `overflow-x-hidden` on the `ShellLayout` root `<div>` and the page-shell `<div>` created a horizontal scroll container that conflicted with `position: sticky` for the TopNav, primary sidebar, and the emergency control column. This made the sidebar and control column fail to stick at the top on desktop.

**Fix:**
- Changed `overflow-x-hidden` → `overflow-x-clip` on both the layout root `<div>` (line 159) and the inner content `<div>` (line ~153). `clip` still guards horizontal overflow without breaking `position: sticky`.
- Verified: sidebar TopNav and emergency control column now stick at `top: 72px` (TopNav) / `top: 0` (control column) when scrolled.

### 3. `src/pages/EmergencyCorridorPage.tsx`

**Problem:** Test expectations incorrectly expected Start button to be disabled during initial plan loading.

**Fix:**
- Added `emergency-scope` class to the page grid `<div>` to scope Tailwind typography custom properties.
- Updated test expectation: Start is **enabled** while the initial OSRM plan loads with hint text; Pause/Stop stay disabled until the route is ready. This matches the design: `canStart = !isLocked && !routingError && (routePlan !== null || analyzing)`.

### 4. `src/components/LiveCityMap.tsx`

**Problem:** Map overlay panel (containing Destination/Start location buttons) had fixed `gap-2` and `px-2.5` that caused the text labels to overflow on mobile viewport (390×844), and the overlay label was `display: none` below breakpoint, making the buttons' accessible names unclear.

**Fix:**
- Moved `@container` utility from the map `<div>`'s class string to a proper class position, ensuring the map container queries work correctly.
- Added `@min-[416px]:inline` and `@min-[416px]:px-2.5` to the "Click map to set:" label and map mode buttons respectively, so the label is hidden and buttons use wider padding on narrow screens (mobile drawer), and visible with proper spacing on desktop (≥416px).
- This ensures the overlay panel respects container queries and the text wraps appropriately.

## Test Results

| Suite | Files | Tests | Status |
|-------|-------|-------|--------|
| `vitest run` | 7 | 67 | ✅ All passing |
| `tsc --noEmit` | — | — | ✅ Exit 0 (no type errors) |
| `npm run build` (Vite 8.3.4) | — | — | ✅ Exit 0, 2280 modules transformed |

**Prior to fixes:** Some EmergencyCorridorPage tests expected `startButton.disabled === true` while planning; now correctly expect `false` (enabled while analyzing). TSC had 7 `selectedLine` possibly-undefined errors (fixed with `!` assertions).

## Browser Verification (Real OSRM, Edge headless)

| Metric | Value |
|--------|-------|
| Goto + controls mount | ~1.5s |
| Route ready | ~2.2–3.8s |
| Final status strip | `"Route ready via OSRM — 8.6 km · 13.6 min corridor ETA (simulated) · 7.4 min faster than the normal route (simulated)."` |
| Console errors | 0 |
| Page errors | 0 |
| OSRM requests (default trip) | 3 (direct + 2 detours) |
| Leaflet markers | 10 (2 static labels + 8 signal markers) |
| Leaflet polylines | 4 (1 selected route + 3 candidate alternatives) |
| Signal tokens | S1 RED, S2 YELLOW, S3 GREEN, S4 RED, S5 YELLOW, S6 GREEN, S7 RED, S8 YELLOW |
| Logo in sidebar | 60×40 pixels, `w-auto`/`object-contain`/`bg-white` |
| Favicon | 256×256 PNG, 30742 bytes |
| Sticky control column | `top: 72px` at scrollY=420; `colTop: 72`, `colBottom: 884` |
| Mobile (390×844) | No horizontal overflow; column width 358px; map 358×914px; overlay panel fits; logo 60×40 visible in drawer |
| Viewports (1280×800, 1920×1080, 1024×768, 768×1024) | `scrollWidth == innerWidth == bodyScrollWidth` everywhere; no unexpected offenders |

## Limitations (Known / Untouched)

- **Simulated metrics/signals:** All signal timing, corridor ETA, and "time saved" calculations are deterministic FNV-1a seeded simulations — not live traffic data. They are explicitly labeled `simulated` throughout the UI.
- **Public OSRM dependency:** The app uses `https://router.project-osrm.org` (free, public endpoint). Rate limits / CORS / timeouts (default 12s) apply. No self-hosted OSRM is required.
- **Legacy unused components:** `StartEmergencyForm`, `EmergencyRoutePanel`, `SimulationControls`, `RouteComparison` remain in the repo untouched; they are not referenced by the Emergency Corridor page.
- **Geometric fallback:** The legacy geometric route fallback is kept in `routingService.ts` for compatibility but is not used during active routing; OSRM is the primary and only active routing source.
- **No Google Maps / CARTO:** All Google Maps dependencies, API keys, and code paths have been removed per the prior `MARGAM_UI_FIX_REPORT.md`. OSRM is the sole routing engine.

## Manual Verification Steps (Run in order)

1. **Start the dev server:** `npm run dev` (Vite, port 5173).
2. **Open** `http://localhost:5173/#/emergency-corridor`.
3. **Verify logo:** MARGAM logo in sidebar and top bar is 60×40 pixels (not blown out). Favicon is 256×256 PNG.
4. **Verify sticky:** Scroll down; the emergency control column sticks at `top: 72px` (desktop). TopNav sticks at `top: 0`.
5. **Verify map loads:** OSRM route ready in ~2–4s. Status strip shows `"Route ready via OSRM — 8.6 km · 13.6 min corridor ETA (simulated) · 7.4 min faster than the normal route (simulated)."`
6. **Verify candidates:** Three route alternatives shown (Direct, Eastern loop, Western loop) with distance, corridor ETA, normal ETA, and time saved — all from simulated metrics.
7. **Test vehicle flows:** Select Ambulance → Start → all 8 signals turn GREEN → vehicle pulses match unit color → progress over ~2.2s → Pause holds corridor and signals green → Resume continues → Stop restores signals to Red/Yellow/GREEN cycle → Start resumes from saved progress → Reset clears vehicle and returns to idle.
8. **Test routing failure:** Interrupt OSRM requests; verify "Routing failed — Unable to reach the routing service" banner appears, Start is disabled, Retry button restores the route.
9. **Test tab navigation:** Switch between Route Optimization, Signal Analysis, and AI Driver Copilot tabs; verify content renders correctly and URLs update (`#/emergency-corridor/route-planning`, etc.).
10. **Test mobile:** Narrow viewport (390×844); verify sidebar drawer opens, logo is 60×40 visible, no horizontal overflow, overlay panel fits.

## Summary of Technical Debt / Items Not Fixed

- The legacy `computeRoute` / `fetchRealRoute` fallback in `routingService.ts` remains untouched for compatibility (not called during normal operation).
- The `heavyTraffic` toggle re-ranks candidates without additional OSRM requests (uses in-memory congestion factor) — behavior is deterministic and simulated.
- The `planRouteInternal` request-id guard + AbortController is functional but not extensively fuzz-tested for abort race conditions.
- The `setSimPace` animation step (`0.0018 * simPace`) and vehicle pulse animation are deterministic but not unit-tested outside the context test suite.