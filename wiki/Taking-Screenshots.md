# 📸 Taking Screenshots in the Car

You can capture screenshots directly on your Mazda Connect screen using either the built-in key combination or a manual command in 💻 [Terminal](Terminal) / 🔐 SSH.

## ⌨️ Method 1: Key Combination (Built-in `kapture` Service)

The Mazda firmware starts a service called `kapture` at boot.

- Press **Back + Star** (the Favorites button) together on the commander cluster.
- No hold is needed, the order does not matter, and no other keys should be held first.
- This saves a screenshot automatically.

### 📂 Where to Find Screenshots (Method 1)
- Screenshots are saved in `/tmp/mnt/data/screenshots/` (same as `/data/screenshots/`) as `screenshot-N.png`.
- This is permanent storage, so the files survive reboots.
- Only the **last 5** screenshots are kept; older ones are deleted automatically.

### 🔢 What `count.bin` Is
- `count.bin` is a 4-byte little-endian counter in the same folder (`/data/screenshots/count.bin`).
- It holds the number used for the next screenshot name.
- **Example:** If `count.bin` is `11`, the last saved screenshots were `screenshot-6.png` through `screenshot-10.png`.

## 💻 Method 2: Manual Command (Terminal / Script)

If you are using 💻 [Terminal](Tweak-Terminal) or 🔐 [SSH Access](Tweak-SSH), you can capture a screenshot manually into `/tmp`:

```sh
cd /tmp/<work-dir> && XDG_RUNTIME_DIR=/tmp /usr/bin/screenshot
```

- This writes `wayland-screenshot.png` (`800x480`) into the current directory.
- Keep the working directory inside `/tmp` so the PNG does not land on permanent storage.
- Copy `wayland-screenshot.png` to your USB stick and delete the temporary copy afterward.
