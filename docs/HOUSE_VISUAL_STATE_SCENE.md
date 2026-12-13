# House overview and visual state scene

The base panel `Дом сейчас` uses the approved five-tab overview from UI `1.0.3-beta010`.
The [House compliance record](NIKAS_SPECIALIZED_PANEL_COMPLIANCE.md) identifies
the House-specific presentation alongside NikaS UI Standard v2.2.

NikaS House `0.1.0` transferred the visual state scene and its state semantics
from `ha-contract-generated-ui` `0.38.2` at `f5bff81` into an autonomous,
integration-owned Home Assistant panel.

## Route and ownership

The parallel acceptance route is:

```text
/dashboard-house-v13/home
```

If that route is already owned, the integration leaves it untouched and does not
register an alternative. The preserved `/dashboard-house-v12/home` owner is never
replaced. The sidebar title is `Дом · новая`. The v13 panel uses Home Assistant
`panel_custom` and the self-contained `nikas-house-panel` web component. The House
panel is no longer exported under `lovelace.dashboards:` and does not depend on a
Sections view or `custom:nikas-house-main-hero` being constructed by Lovelace after a cold
refresh.

The deterministic House YAML and RenderTrace remain available as review evidence, but they are not the runtime host of the overview.

## Native shell

The base shell uses a 60 CSS px header below the effective top safe area,
plus one fixed work viewport. The navigation contains `Обзор`, `Помещения`,
`Телеметрия`, `Статистика` and `Настройки` in equal-width columns. Its position depends
on the Home Assistant panel host width, including changes to the HA sidebar.

| Host width | Header and navigation |
|---|---|
| From 940 CSS px | Branded title with both versions, five 44 CSS px tabs, the HA menu and refresh controls. The header aligns with the centered work frame, which is at most 1280 CSS px wide. |
| Below 940 CSS px | HA menu, centered title plaque with the UI version, and refresh. Five 52 CSS px tabs sit in the 64 CSS px bottom navigation above the effective bottom safe area. |

The menu button dispatches the standard composed and bubbling `hass-toggle-menu`
event. The title returns to `/home/overview`, and refresh calls `nikas_house.refresh`.
The settings view shows both versions. The tabs use 20 CSS px MDI icons and
8 CSS px corner radii. The light theme
uses the ZONT surfaces and borders, a warm `#f4f1ee` compact title plaque and a
tint derived from `#f5c443` for the selected tab. Keyboard focus can follow the
same tab when resizing moves the navigation.

In the compact header, menu and refresh align to opposite edges of the
safe-area insets. Both buttons stay 44 × 44 CSS px, vertically centered
with the title and at equal distances from it through refresh feedback.

## Hybrid native-scroll / transform canvas

The work viewport contains exactly one transform target. Its complete durable presentation state is:

```text
{ scale, x, y }
transform: translate3d(x, y, 0) scale(scale)
```

The implementation never uses CSS `zoom`, `scrollLeft` or horizontal native scrolling as a canvas position engine. At 100% the work viewport deliberately owns ordinary native vertical scrolling; transform panning is enabled only above 100%.

Interaction contract:

- at 100%, one finger performs ordinary vertical scrolling and `x = y = 0` remain fixed;
- above 100%, one finger pans only along axes where scaled content exceeds the viewport;
- two fingers scale around their midpoint;
- coordinates are clamped to measured scaled-content bounds;
- the final transform persists locally per panel/client;
- two-finger double tap resets to `{scale:1,x:0,y:0}`;
- a completed pinch at 97–103% snaps to exact 100%;
- reset/snap briefly shows `Масштаб 100%` outside the transform;
- the second finger cancels pending hold interaction;
- post-gesture clicks are briefly suppressed;
- ordinary taps and stationary holds remain available when no gesture is recognized.

The shell and live scene DOM are created once. Home Assistant state updates patch only existing text, attributes and classes inside the live House content, so telemetry cannot recreate the background, fixed chrome, viewport or transform target. The optional two-level connection/freshness indicator is intentionally absent from `Дом сейчас`.

## Visual and semantic layers

1. **Decorative asset** — `frontend/assets/house-hero-photo-day-v3.webp` is local, portrait-oriented and contains no entity ids or live readings.
2. **Live scene** — `frontend/nikas-house-hero.js` renders current values and semantic state colors.
3. **Base shell** — `frontend/nikas-house-overview.js` owns the header, adaptive navigation, transform canvas and gestures.
4. **Semantic source** — the backend resolves only verified private `SemanticInventory` roles and sends a data-only panel config.
5. **Navigation** — all detail routes come from `PanelManifest + NavigationContract`; the frontend invents no subsystem paths.

## Desktop layout

The wide work area has three columns. Counts, weather and time are on the
left. Perimeter, cameras and utilities are on the right. The original 2:3
photo is fitted to the available height and center-column width. The zone
outlines and labels use the photo's source coordinates. The gate label moves
below its outline when the rendered photo is short enough that a label above
would overlap the window outline.

Desktop layout uses the available panel width and falls back to the compact
scene in short viewports. Browser acceptance covers 1440 × 900 and 1280 × 720
with the Home Assistant sidebar open, as well as the compact phone scene.

## Truthfulness rules

- `unknown` and `unavailable` never become green/normal.
- Green cards and callouts mean confirmed normal or closed. Yellow means
  confirmed activity or opening. Pink with an orange status means an error,
  warning or incomplete data. Weather and date use the information blue.
- The three House phase sensors are upstream of the LIDER PS7500W-30 stabilizers. Their status follows the stabilizer passport: normal in the nominal `150–265 V` range, warning in the extended working `125–275 V` range, emergency outside it. Downstream sensors, once verified, use the separate ГОСТ `198–242 V` policy and are never inferred from upstream phases.
- Sectional-gate and entrance-door outlines use only their physical access sensors.
- The window outline remains a conservative aggregate cue, not a fabricated mapping to a pictured physical window.
- A flame marks the gas boiler only with verified, current eBUS modulation
  above 0%. The reserve icon marks the closed ZONT relay no. 8. Each missing
  signal is shown independently from known activity and the boiler diagnostics.
- Unsupported runtime, power, alarm or reserve values are never invented.

## Release acceptance

- the selected unowned House route opens after a cold app refresh without a Lovelace configuration error;
- `☰` opens the native Home Assistant menu;
- the header and active navigation stay at fixed screen coordinates while only the work viewport scrolls;
- widths directly before and after the navigation transition show the appropriate version line and all tab labels, with equal tab widths, keyboard focus and the expected 44 or 52 CSS px tab height;
- exactly one viewport and one transform target survive repeated telemetry updates;
- native vertical scroll at 100%, bounded enlarged pan, pinch, two-finger reset, 97–103% snap and local persistence work in the iOS Companion App;
- all four utility cards remain reachable in the work viewport;
- gestures do not activate detail navigation or Home Assistant interactions accidentally.
- telemetry, clock updates and upward/downward scrolling do not flash or recreate the scene.
