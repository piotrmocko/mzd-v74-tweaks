# Update MZD Installer

Checks GitHub for a newer version of MZD Installer and its tweaks over the car's own Wi-Fi and downloads it to this USB drive.

## Usage

1. Install **System -> Secure Downloads (curl)** once. It makes the secure connection to GitHub.
2. Join a Wi-Fi network or phone hotspot in the car settings. The built-in radio is 2.4 GHz only.
3. Open **Tools -> Update MZD Installer** and select **Run**. **Only check** reports the version without downloading.
   **Download even if same or older** always downloads, for example to repair the USB drive or go back to another repository.
   **Release** offers the releases of the selected repository; the list is loaded when you open the view.
4. When the update is ready, select **OK**. MZD Installer closes, applies it and opens again, unless a restart of the CMU is pending; then the CMU restarts. **Cancel** deletes the download, and so does the action **Delete the download** later.

## Other repositories

**Repository** appears once you add a source. It lists **Official** (`piotrmocko/mzd-v74-tweaks`) and, by file name, every source on the USB drive in `user/update-installer/sources/`.
A source is two files with the same name (lowercase letters, digits, `-` and `_`):

- `<name>.conf` with one line: `repository=<owner>/<repository>`
- `<name>.pem`: the public key that signs its releases

> **Warning**: Releases run with full access to the car. Add only a repository you trust, with a key from its owner.

Without a key only **Only check** works. Updates keep these files.

For a repository that does not sign its releases, add the line `unsigned=true` to its `.conf`. The car then only
checks that the release comes from GitHub. The official repository is always checked for its signature, so a source that points to it is ignored.

To install branches of such a repository too, also add the line `branches=true`. Then choose **Branch** in **Install**. Without `unsigned=true` it has no
effect, because branches are never signed. A branch is downloaded unless the USB drive already has its latest commit.

## Notes

- Only MZD Installer on the USB drive is updated. Installed tweaks stay as they are until you update them.
- `installer.conf`, `user/`, `scripts/`, `reports/`, `exports/` and `installer-logs/` are kept.
- `tweaks/`, `lib/` and `ui/` are replaced. The previous version stays in `update/old/` until the next download.
- Your own folders in `tweaks/` are kept, unless the new release has a tweak with the same folder name. Tweaks that a release
  drops are removed. Changes to an official tweak, and files you added to `lib/` or `ui/`, are not kept.
- You can copy MZD Installer to the USB drive on a computer at any time, also after an interrupted update.
- Does not start while an interrupted **Update All** still needs tweaks from this USB drive.
- The download must carry a valid release signature, unless its repository is marked `unsigned=true`. Without one nothing is changed.
- An update interrupted by a power loss continues the next time the USB drive is plugged in, if its file system survived.
- If an update cannot be applied, the previous version is restored and MZD Installer opens again with a message.
- Needs a valid date in the car (from GPS sync), about 64 MB of free space (160 MB for a branch) and internet access. Wireless Android Auto or CarPlay can keep the built-in Wi-Fi busy.
