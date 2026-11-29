# Walkthu #411: [UI] Walkthru: more phone controls are under 44px (top tabs, Select, Reset, Cancel/Save, colour rows)

Original issue: https://github.com/IsaiahCalvo/Walkthu/issues/411
State when backfilled: closed

## Steps taken

1. Sign in to Walkthru Nightly.
2. Set DevTools to Responsive, 400x626.
3. Look at Home (Walkthroughs, Templates) and Settings; inspect each control above and read its box size.

## What went wrong

On a phone-width screen, many everyday controls are much smaller than the 44px touch size already used in #405. #405 only lists the walk-tab close button, the rename-template pencil and the User menu. These other controls are also too small and are not named there. Open PR #408 says it enlarges phone touch targets to 44px; please check that it covers the controls below too.

## Where and how big (measured in DevTools, 400px wide)
- Top tabs Walkthroughs / Templates / Settings: about 29px tall
- Select button (Walkthroughs and Templates lists): about 32px tall
- Reset: about 43x21
- Cancel and Save (Settings and dialogs): about 30px tall
- Colour rows (Ring, Fill, Text color): about 33px tall
- User menu avatar (already in #405): 24x24, listed again so the whole phone screen is checked at once

## What it should do

Same as #405 and Walkthru PR 328 ("phone sizes ... bigger tap targets"): frequent phone controls are about 44px tall so a thumb can hit them. This is a size fix only. No new layout, wording or colour.

## Files

- `09-phone-templates.png`
- `10-phone-settings.webp`
- `15-phone-user-menu-small-target.webp`

These files were stored only on the shared tester/Lens machine and are now on the `qa-evidence` branch so any agent or machine with repo access can see them.
