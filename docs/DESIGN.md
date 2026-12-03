# DESIGN.md: changeme

Written from the final source in `web/src/styles.css`, `web/src/Panel.tsx`, `web/src/App.tsx` and `web/src/ConnectSheet.tsx`. (The brief asks for a repository-root `DESIGN.md`; this assignment may only write `web/**`, `dist/**` and `docs/**`, so it lives here.)

## Overview
A thin control layer over a site that someone else (the swarm) builds. The framed site owns the viewport; changeme owns only a 48px bar and a wish panel. The look is the brief's: system monospace, lowercase, white and black, 2px square borders, no shadows, 44px tap targets, light blue `#BFE3FF` as the single accent. Dense, list-like, chat-panel composition; the main action (write a wish, send) sits directly under the batch progress so it is on the first phone screen.

## Colors (`:root` in `web/src/styles.css`)
| Token | Value | Use |
| --- | --- | --- |
| `--ink` | `#000` | text, all borders, focus ring |
| `--paper` | `#fff` | bar, panel, inputs, buttons at rest |
| `--accent` | `#bfe3ff` | primary button, progress fill, empty canvas, success note, pressed state |
| `--muted` | `#444` | helper text, token numbers |
| `--error` | `#a4001d` | validation and failure text, invalid input border |
Hover `#e6f4ff`; accent hover `#a6d8ff`, accent pressed `#8ecdff`; disabled `#555` on `#f2f2f2` with a `#767676` border. Contrast passed the taste@1 probe's measurement at 320/390/1440 (see docs/VALIDATION.md); no other ratios were measured.

## Typography
One family: `--font` = `ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, "Liberation Mono", "Courier New", monospace` (system fonts, nothing loaded). `body { text-transform: lowercase }`; inputs keep `text-transform: none` so a visitor sees exactly what is sent. Sizes: `--t-small` 13px (helpers, tags), `--t-body` 15px (everything else, headings `.h` at 700), `--t-input` 16px (inputs, avoids iOS zoom), `--t-display` `clamp(32px, 9vw, 72px)` at 700 with -0.03em for the empty canvas headline "this site is ____", the heaviest and largest type. Weights 400 and 700 only. Numbers use `.num` (tabular figures). Wishes wrap with `overflow-wrap: anywhere`; nothing is truncated.

## Layout
- `.bar`: fixed, 48px, brand left, "wishes" toggle and wallet control right, separated by 2px left borders; buttons fill the bar height.
- `.stage`: fixed below the bar, holds the iframe (`sandbox="allow-scripts"`, no same-origin/forms/popups/top navigation) or `.canvas`.
- `.panel`: ≥640px a right column `--panel-w` 400px wide; <640px a bottom sheet, full width, `max-height: min(72vh, 100% - bar - 96px)` so part of the site always shows. It scrolls on its own (`overscroll-behavior: contain`); the page body never scrolls.
- `.block`: 12px padding (`--gap`), 2px bottom rule; the only spacing unit besides 8px inner gaps.
- `.canvas`: text at the bottom-left on wide screens (right padding clears the panel), at the top on phones (above the sheet).
Checked at 320, 390 and 1440: no horizontal scroll.

## Elevation & depth
Flat. No shadows anywhere. Layers are separated by 2px black rules; overlays (connect sheet) use a 35% black backdrop.

## Shapes
Square corners only (`border-radius: 0`), 2px borders (`--line`).

## Components
- **Button** `.btn` (secondary), `.btn-accent` (primary), `.wide`, `.sq` (44px square arrows). States: hover, active, `:focus-visible` (2px ink ring, 2px offset), disabled. Min height 44px.
- **Panel blocks** (`Panel.tsx`): progress (`.meter` with `role=progressbar`), wish form (textarea + live `n/140` count + helper that turns into the error), "send now · price" (full live price) and amount + "join the batch" (from 0.1), status note (`role=status`, `.note.ok/.err`), "keep it moving" offers (`OfferRow`: one sentence + one button, shown only when the contract allows the call), version navigator (‹ ›), wish list (`.wishes`, `#id` tag, struck-through text plus a bordered `cancelled` label).
- **Connect sheet** (`ConnectSheet.tsx`): `.sheet-bg` + `.sheet` dialog, 48px `.row`s with 28px `.ic` marks, × close, Escape and backdrop close, bottom sheet under 640px. Connected: short address button with a "disconnect" menu. Wrong chain: one "switch to ethereum" button.

## Do's and don'ts
- Do start a new surface as a `.block` inside the panel, using `.h` for its title and `.btn` for its action.
- Do render any wish or remote text as React text (never `dangerouslySetInnerHTML`).
- Do keep one accent; use `--accent` only for the primary action, progress and success.
- Don't add shadows, radii, a second font, uppercase or tracked labels.
- Don't put any wallet control inside the framed site or outside the bar/panel.
