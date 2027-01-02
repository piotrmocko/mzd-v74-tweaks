# Boot Animation collections

The user selects a collection before Install (`setting.collection` in the manifest). Only the selected folder is
saved on the car; changing it means uninstalling and installing again.

- `assets/animations.tsv`: the stock files that a collection can replace (five `.ivf` animations and
  `Mazda.png`), with their OEM MD5. Restore System also reads the fingerprints from this file.
- `assets/collections/<collection>/`: the replacements, named like the stock files. A collection can replace one,
  several or all of them; the others stay stock.
- `collections.sh`: lists the animations of the selected collection for `run.sh` and `reset.sh`.

## Adding a collection

1. Add `assets/collections/<collection>/` with the `.ivf` files (VP8, 800x480) and, if needed, `Mazda.png` (800x480). The
   folder name is the option token: lowercase letters, digits, underscore and hyphen, at most 32 characters.
2. Append the token to `setting.collection.options` and its name to `setting.collection.labels` in `manifest.conf`.
3. Add a row per file to `managed-paths.tsv`: `patch<TAB>/jci/resources/<file><TAB>collection=<collection>`.
4. Raise `version`, and describe the collection in the tweak's README and wiki page.

No script changes are needed. `tools/validate.py` and `tests/tweaks/boot-animation/test_boot_animation.py` check that
the options, folders, files and rows match.

## Widescreen

The `widescreen` collection came from the Widescreen tweak, which had these animations up to version 1.2.0. The two
tweaks no longer conflict. Installed older versions of both still declare the conflict in their saved manifest, so
Install refuses the other tweak until they are updated; see
[Worker contract](../Worker-contract.md#prerequisites-dependencies-and-conflicts).
