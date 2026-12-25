---
name: gui-extension-dev
description: Build, change or review in-car GUI code (Applications menu views, settings rows, residents, Lua services, native screen overrides) and preview it in the browser or in mzd-emu. Use for any change under usb/lib/gui-runtime or to a tweak's view.js, resident.js, view.html, CSS or service/entry.lua, and when a view works in the emulator but not in the car.
---

# GUI extension development

The API is documented in [Gui-extensions.md](../../../development/Gui-extensions.md) and the emulator setup in
[Gui-extension-testing.md](../../../development/Gui-extension-testing.md). Read the section you need there first.
This skill adds the working order, a review checklist and the traps those pages do not cover.

## Workflow

1. Start from `development/examples/gui-hello-world/`, or from the closest existing tweak. Android Auto Settings is
   the reference for a settings view with a service.
2. Preview while editing:

   | Goal | Command |
   | --- | --- |
   | Quick look, no emulator | `sh tools/preview-menu.sh --tweak <id>` |
   | Real GUI framework | `sh tools/preview-menu.sh --tweak <id> --emu <path-to-mzd-emu>` |
   | Widescreen | add `--widescreen` to the `--emu` command |
   | Save or reboot failure | add `--fail-save` or `--fail-reboot` |

   These are the only commands here that run on the host. Tests run in containers (skill: `run-checks`).
3. If the view uses a Lua service, update its browser mock in `tools/preview-gui-services.js` in the same change.
4. Run `test_gui_extensions.py`, `test-gui-runtime.cjs`, `test-es5.cjs` and the tweak's own tests.
5. Report emulator and vehicle results separately. If it was never run on a CMU, say so in the pull request.

## Review checklist

- Styling is in the tweak's CSS file. JavaScript sets only computed values (position, arc length).
- Both the normal and the widescreen layout were looked at; the widescreen change leaves the normal one unchanged.
- Accent colors follow the selected MZD Tweaks theme. Check with a theme that is not red.
- Wording and controls match the factory UI (for example `Auto`, not `Automatic`).
- Labels fit in the longest translation, not only in English.
- A row that needs another tweak is disabled and says why.
- `gui_api` in the manifest is the lowest level that has the features used.
- Code is ES5, and built-in functions newer than ES5 are not used: `test-es5.cjs` checks grammar only.
- If a hook into a factory screen fails, the factory screen still appears.

## Places a new tweak must be listed

Partial test runs stay green when one is missing, so search for a similar tweak's ID (`git grep -l drivedash`) and compare:

- `tests/contract/cases.py`, `test_workers.py` and `test_gui_extensions.py`
- `.github/workflows/validate-tweaks.yml` for tests of its own
- the tweak lists in `.github/ISSUE_TEMPLATE/bug_tweak.yml` and `.github/DISCUSSION_TEMPLATE/`
- `site/src/icons.mjs`, the wiki page `wiki/Tweak-<Name>.md` and `wiki/Tweaks.md`

## Emulator traps

- The emulator must serve `/data_persist/` and `/data/integration/`. If every tweak view fails to load, check for 404s first.
- After an edit, run the preview command again to stage the files, then reload without the browser cache.
- Without the factory fonts in `mzd-emu/jci/fonts/` a fallback font is used, so text widths are not exact. Compare
  with an existing label known to fit instead of relying on pixel numbers.
- The emulator uses a modern browser. It does not show Opera-only syntax or rendering problems.

## Traps seen in the car, not in the emulator

- **A wrapped `framework.routeMmuiMsg` can see one message twice.** While a screen transition runs, the framework
  queues the message and later sends the same object through the wrapper again. Decide only when the framework is
  idle, and mark each message object as handled.
- **A repeated `ctxtChg` is not a new page.** After `SelectSwitchView` the MMUI can announce the current context
  again before it moves on. Do not advance once per `ctxtChg`.
- **Hiding a factory button with CSS does not disable it.** The commander still reaches it, so handle the controller
  events as well.
