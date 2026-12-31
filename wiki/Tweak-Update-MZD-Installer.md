# 🔄 Update MZD Installer

*Part of [All Tweaks](Tweaks) (Tools)* · Version **1.1.0** · Firmware **any**

Checks for a newer version of MZD Installer and its tweaks over the car's own Wi-Fi and downloads it to your USB drive, without a computer.

> [!NOTE]
> Tested in a car on firmware 74.00.324 with an unsigned release from a fork and an earlier version of the download code. A signed official update has not been tried in a car yet. It needs [Secure Downloads (curl)](Tweak-Secure-Downloads) for the connection to GitHub and shows a warning until that is installed.

## ⚙️ Settings

- **Action**: **Download if newer** (default), **Only check**, **Delete the download** (if you have not applied it yet), or **Download even if same or older** to download the same version again, or to go back to an older release or to a repository with an older version.
- **Repository**: the GitHub repository to update from. Only shown after you add another one, see below. **Official** is `piotrmocko/mzd-v74-tweaks`; the others are listed by their file name.
- **Install**: **Release** (default) or **Branch**. Only shown for a repository that you added with branches, see below.
- **Release**: **Latest release** (default) keeps you up to date. To go back after a problem, pick one of the last 10 releases and set **Action** to **Download even if same or older**. A release marked **no signature** can only be installed from a computer. The list is loaded from GitHub when you open the tool, so join Wi-Fi first.
- **Branch**: shown instead of **Release** when you choose **Branch**, to try a change before it is released. It is not signed and may not work, so use a release for everyday driving. The default branch is first, then the ones that changed last. If a repository has more than fit in the list, a note says so.

### Adding a repository

Create two files with the same name in `user/update-installer/sources/` on the USB drive:

- `<name>.conf` with one line: `repository=<owner>/<repository>`
- `<name>.pem`: the public key from the owner of that repository

Updates of MZD Installer keep these files.

If the repository does not sign its releases, leave out the `.pem` file and add a second line to the `.conf` file: `unsigned=true`. The car then only checks that the release really comes from GitHub. It is then listed as **`<name>` (unsigned)**. The official repository is always checked for its signature, so a file that points to it is ignored.

To install its branches too, for example to try a change before it is released, add a third line: `branches=true`, and then choose **Branch** in **Install**. It works only together with `unsigned=true`, because branches are never signed. A branch is downloaded unless your USB drive already has its latest commit.

> [!WARNING]
> Releases run with full access to your car. Add only a repository you trust. With `unsigned=true`, anyone who gets into the owner's GitHub account can also reach your car.

## 🚀 How to Run

1. Install **System > Secure Downloads (curl)**. You need to do this only once.
2. In the car settings, join a Wi-Fi network or a phone hotspot (2.4 GHz).
3. In MZD Installer, select **Tools > Update MZD Installer** and select **Run**.
4. When it reports that the new version is ready, select **OK**. MZD Installer closes, applies the update and opens again. Select **Cancel** to delete the download instead. Keep the USB drive plugged in until it does. If an installed tweak needs a restart and you choose **Restart**, the update is applied first and the CMU then restarts.

## 📂 Notes

- Only MZD Installer on the USB drive is updated. Installed tweaks stay as they are; update them from the menu afterwards.
- Your settings, scripts, backups and reports on the USB drive are kept. The previous version stays in `update/old/` until the next download.
- Tweaks you added to `tweaks/` yourself are kept, unless the new release has one with the same folder name. Tweaks that a release drops are removed.
- Changes you made to an official tweak, and files you added to `lib/` or `ui/`, are not kept. To keep a changed tweak, copy it to a folder with its own name and `id`.
- Every download must carry a valid release signature, unless its repository is marked `unsigned=true`. Without one, nothing is changed. Older official releases were not signed, so they can only be installed from a computer.
- A release or branch without Update MZD Installer can be installed, but you then need a computer to change the version again.
- **"Could not verify that the answer comes from GitHub"**: The car has no valid date, or Secure Downloads (curl) is too old. Turn on **GPS sync** in the Mazda **Settings** and wait for a GPS signal. If that does not help, update the USB drive on a computer.
- If the power fails during the update, it continues the next time you plug the USB drive in, if the file system of the drive survived. You can also copy MZD Installer to it again on a computer.
- If **Update All** was interrupted, finish it first: it may still need tweaks from this USB drive.
- If an update cannot be applied, the previous version is restored and MZD Installer opens again with a message.
- Wireless Android Auto or CarPlay can keep the car's Wi-Fi busy. Disconnect it if the car has no internet connection.

## 🙏 Credits and License

- License: CC BY-NC-SA 4.0 (non-commercial use only).
