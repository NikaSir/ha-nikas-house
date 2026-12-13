# House panel compliance

Scope: the autonomous main House panel at the dedicated parallel route
`/dashboard-house-v13/home`. The existing `/dashboard-house-v12/home` owner is preserved.

| Requirement | Status |
|---|---|
| NikaS UI Standard v2.2 / Navigation v1.3 document parity | PASS — shared documents pinned to `f2c934ab7279` |
| Approved ZONT appearance for the House base panel | The local `base_presentation` profile records the warm surfaces, 8 px controls, 20 px tab icons and selected-tab accent |
| Complete UI and integration versions | Shown in the wide header and in Settings. The compact header shows the UI version. Real phone acceptance remains GAP |
| One integration-owned route | PASS |
| Existing YAML routes preserved | PASS |
| Header and active navigation outside the work canvas | Production-bundle browser regression for both navigation layouts |
| One work canvas | PASS |
| Explicit Home Assistant navigation; no browser-history Back | PASS |
| Unknown and unavailable remain explicit | PASS |
| Missing/private inventory preserves route with fail-closed content | PASS — unit/static evidence; live HA retry acceptance remains GAP |
| Refresh is read-only, single-flight and does not reload the page | PASS — production regression; browser animation remains GAP |
| Host-bound 60 px header, 64 px compact navigation and boundary guard | Production-bundle checks. Native viewport matrix remains GAP |
| Five equally sized, fully labeled tabs | 44 px in the header at host widths of 940 px or more, 52 px in the bottom bar below 940 px. Production-bundle browser regression covers resizing, focus and routes |
| No connection plaque on `Дом сейчас` | PASS |
| Autonomous packaged frontend bundle | PASS |
| No Infrastructure, Actions, Rooms or generated-panel runtime | PASS |
| Destination-panel return allowlists switched to v13 | PASS for migrated owners; remaining repositories are tracked separately |
| House publication through `main`, without GitHub Releases | PASS — approved repository policy; target HACS delivery acceptance remains GAP |
| Target-phone visual and lifecycle acceptance | GAP |

The approved House layout uses five tabs and places both versions in Settings
when the compact title has only the UI version. These choices apply to House.
The pinned shared standard retains its base navigation and title rules.

Detailed panels are evaluated in their own repositories and are outside this compliance record.
