# Changelog

## Unreleased

- Add the launcher foundation (Phase 0, slice S0.1): an installable React app with the seven regions, home grid, dock and sidebar, Core sheet, light and dark themes, a data layer with made-up sample data, the Neural Bus, an offline shell and security headers. Region screens are not built yet.
- Harden S0.1 before the region screens: refuse malformed or future dates and out-of-range values; tick "Fuel to target" only when the day's calories reach it; keep a priority open when its task is deleted or parked; never overwrite a saved-data backup, and back up another tab's unreadable save; reject saved data with damaged rows; keep the previous release's cache for open tabs; update the service worker when a public file changes; fit the dock on 320 px screens; refuse unknown binary files in the privacy scan.
- Add the shared surface for the region screens (Network, Mind and heat-adjust rules, `Meter`, `DayStrip`, countdown, WebGL and theme hooks, pillar colors) and document it in the specification.
- Add the `app` CI job with unit and browser tests, and checks for raw colors, personal data and first-load size.
- Set up the repository: CI checks, pull request template, workflow guide and roadmap.
- Delete merged branches automatically after each merge into `main`.
