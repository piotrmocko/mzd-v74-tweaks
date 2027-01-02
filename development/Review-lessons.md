# Lessons from reviews

Mistakes that pull request reviews found, written as checks. Go through the sections that match your change before
you open a pull request, and again when you review one. The rules themselves are in the
[worker contract](Worker-contract.md) and the [contribution guide](CONTRIBUTING.md); this list is what was missed
despite them. The numbers point to the pull request where it happened.

The documentation comes first. Where a lesson disagrees with a document in `development/` or a skill, follow that
document and correct the lesson.

## Interruption and recovery

- Never delete an owned folder in place. Rename it to a recognized temporary first, then delete it, so a power loss
  cannot leave a partial payload under the real name. Do this in every path that removes it: uninstall, the rollback
  of a failed install and of a failed uninstall, and Restore System. Also let the next run finish when only the
  temporary is left. (#165, #205)
- When you fix one instance of a problem, search for the same operation in the other paths and fix them in the same
  change. (#205)
- A failed or unfinished operation must not remove the only copy of the previous files when it is run again. (#206)
- A failure that happens after the user has left the screen must be shown at the next start, not only logged. (#206)
- State that outlives a run, especially on the USB drive, can be stale or meet another car. Say when it expires and
  what it is tied to. (#193)
- Files under `data_persist` survive a firmware re-flash, `/jci` does not. Check the `/jci` hook itself before
  relying on it, or the user can be locked out with no way back from the car. (#179)
- A reset hook must not block Restore System for a tweak that is not installed, or for a file that can be restored.
  See [When a hook may refuse](Worker-contract.md#when-a-hook-may-refuse). (#210)
- Saved packages run their own saved code. A message that tells the user to run a saved uninstaller or
  `Apps and menus only` must work with the old code in that package. (#158)
- In Restore System and recovery, archive a file to the USB drive before changing or deleting it, and verify the
  archive and `sync` before deleting the original. What a confirmation promises, such as archiving removed data
  first, has to be true in every scope. (#86, #101)
- Keep the record needed to resume until the whole cleanup has finished, and fail if that record cannot be
  written. Do not report success when something was left that blocks the next install. (#101)
- A backup of a catalogued file has to match its fingerprint; do not weaken that check. An old or foreign backup
  can put another firmware's file on the car. Uncatalogued backups are restored only as
  [Restore System](tweaks/restore-system.md) describes. (#86)
- When a write fails, check whether the target changed before rolling back, and check free space before creating a
  backup. A full partition must not be reported as `Do NOT reboot` while the file is intact. (#84)
- A system file that a tweak patches needs rows in `oem-catalog.tsv` for every supported firmware, also when the
  tweak's own table declares it, or its backup is unverified when only Restore System is on the USB drive. Replaced
  images and animations are covered as the catalog header says. (#213)

## Shell workers

- A function returns the status of its last command: one that ends in a false `[ -n "$4" ] && ...` fails. Use
  `if`. (#4)
- `return` takes only a number; print a value and capture it instead. `$?` after an `echo` is the status of the
  `echo`. (#10, #21)
- Text used inside an `awk` or `sed` pattern is a regular expression. Compare exact tokens. (#99)
- A check must fail when its command fails. `[ -z "$(tail -c 1 "$1")" ]` passes when `tail` fails; test the exit
  status too, or compare with the expected value. (#140)
- Give each check its own error message. Two conditions joined with `&&` report the wrong cause. (#140)
- Scratch directories need `trap 'exit 130' INT` and `trap 'exit 143' TERM` next to the exit trap. (#140)
- Anchor matches on attribute names, so that a longer name ending in the same word cannot match. (#140)
- Validate arguments before any path that runs cleanup: a refusal before the lock is taken must not delete the
  files of the session that holds it. (#124)
- A command tweak whose run can change nothing should not ask for a restart then. Print `MZD_REBOOT_REQUIRED` only
  after a change, instead of setting `reboot_required=true`. (#193)
- Data fetched from the network needs a size limit, in `/tmp` (RAM) and on the USB drive. (#206)
- A patch that GNU `patch` accepts can be rejected by the CMU's BusyBox `patch`. Apply and reverse it with both
  against your local copy of the stock file (skill: [firmware-verify](../.github/skills/firmware-verify/SKILL.md)).
  (#213)

## Regions and firmware

- A catalogued fingerprint does not mean a tweak works on that region. Apply and reverse every patch on that
  region's stock file with the CMU-like BusyBox before the tweak accepts its fingerprint. (#116)
- Uninstall has to give back the original bytes on every variant, not just on the one you developed on. (#99, #116)
- Say what was verified: against firmware files only, or in a car. (#116)

## GUI code and services

- A failed undo (unmute, release, restore) needs a bounded retry, like the action it undoes. (#180)
- A late reply or delayed fallback must not override what the user selected meanwhile. Cancel it on the new
  selection, and give every wait a deadline. (#179, #180)
- Between a state check and the action that depends on it, the state can change. Check again afterwards. (#180)
- A missing or unreadable reply is not success. Accept only the expected value. (#180)
- A service's `close()` undoes temporary state that the service set, such as a mute. Saved settings stay. (#180)
- `tick()` also runs after every request, so counting ticks does not measure time. (#180)
- A process started by the background service inherits its environment, including the variables of the install
  worker that restarted it. Clear them. (#179)
- The GUI service handles one request at a time. Commands run in a request or on a timer delay every other tweak;
  keep them short and do not line them up on the same tick. (#119)
- The stock `opera.ini` on the CMU blocks web fonts. (#82)

## Matching the stock interface

- Check a new screen with the theme colors, stock and custom icons and `--widescreen` (font sizes too), in the
  [emulator or preview](Gui-extension-testing.md) and in the [Opera 12 container](https://github.com/piotrmocko/mzd-emu/tree/mzd-tweaks/opera) before
  the car. (#65, #129)
- Do not change stock HTML when styling it can be done on the same elements, so that other tweaks that target them do
  not conflict. (#129)
- Keep the status bar, BACK, menu looping and wording as MZD has them, for example `Auto`, not `Automatic`. See also
  the checklist in the [gui-extension-dev skill](../.github/skills/gui-extension-dev/SKILL.md). (#65)
- Settings added to a stock tab go behind one row with a caret that opens a subpage, not as a block of choices with
  its own header. (#180)
- A row that depends on another setting or on a tweak is disabled, says in its second line what it needs, and keeps
  its saved value. Say the same in the docs. (#65, #129)

## Tests

- Test a change to the manifest or the saved package format against the code of released versions, which stays in the
  car with every installed tweak. See [Upgrade tests](Testing.md#upgrade-tests). (#228)
- Show that a new test fails without the fix. (#205, #210)
- Reproduce the state a real interruption leaves. A saved package is `uninstalling` then, not `installed`, and after
  a successful uninstall there is no saved package at all. (#165, #205)
- A fixture for an old release uses that release's code. The current code with a patched check does not test the
  handoff. (#158)
- A negative test asserts the reason as well as the failure, so that a syntax error or a missing tool cannot pass
  it. (#99)
- A test that searches the repository for names, such as log paths, must read compiled files too. (#149)
- A new test file runs only where a job lists it; see
  [Testing](Testing.md#adding-a-test-without-slowing-the-pipeline). (#99)
- Check that an assertion can fail: `lang="pl"` also matches `hreflang="pl"`. (#138)
- After a rebase or a file move, search for the old path or tweak name in the tests, `run-workers.sh` and the
  website. (#165, #210)

## Documentation and pull requests

- Search `wiki/`, the tweak's README, `development/`, `site/` and the UI strings for statements the change makes
  false, including firmware lists and counts. Avoid adding new counts. (#140, #147, #165, #199)
- The supported firmware in a tweak's README and wiki page matches `firmware=` in the manifest. Do not add more
  firmware or region lists that repeat it; they go stale. (#99)
- A changed default has to be changed everywhere it is written: the config file and its comments, the view, the
  preview tools and the wiki. (#122)
- A new feature bumps the tweak's `version`, also in its wiki page where one is shown. After a rebase, check that
  `development` did not take the same number. (#82, #101, #119)
- After a rebase, check the diff for files that went back to an older copy. (#99)
- Deleting or renaming a wiki page breaks website links in every language. (#210)
- State only what was checked. Say what has not been tried in a car, mark a feature as experimental where users
  rely on that, and do not describe behavior that no test or vehicle record shows. (#165, #180)
- Fill in every section of the [pull request template](../.github/pull_request_template.md), including
  `Validation`, and target `development`. (#179, #193, #205)
- Keep a PR to one feature; split a bundle into separate PRs. (#13)
- Do not commit files copied unchanged from the firmware, also not as test fixtures or restore sources; see
  [Fixtures](testing/Fixtures.md). (#86, #93)

## What not to add

A review finding is not a reason to add code that real use cannot reach.

- Trace the real lifecycle first. An update runs the saved uninstaller before the new installer, so the new patch
  does not need to recognize the old one. (#132)
- Do not handle states that only an unreleased build could leave behind. (#205)
- Do not support an older USB drive with packages saved by a newer one: users are expected to use the latest drive
  or the one they installed with. This is only about older drives: the saved package format stays as
  [Persistent packages](Persistent-packages.md) describes. (#210)
- Do not add a setting where one value suits everyone. (#124)
- Give a large new feature its own tweak instead of growing `mzd-tweaks`. (#180)
- Use `usb/lib/` before writing the same thing in a worker. (#140)
