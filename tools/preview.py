#!/usr/bin/env python3
"""Offline browser preview of the MZD USB Installer UI.

Cross-platform equivalent of tools/preview.ps1 for Linux, WSL2, macOS, and Windows.
Embeds the real UI and manifests in a disposable, offline browser preview.
"""

import argparse
import base64
import http.server
import json
import os
import pathlib
import platform
import subprocess
import sys
import tempfile
import webbrowser


SYSTEM_CHECK_MODES = ("update_unfinished", "update_failed", "update_waiting", "legacy_mzd", "post_reflash", "gui_update", "aio_installed", "upstream_or_modified")


def parse_args():
    parser = argparse.ArgumentParser(description="MZD Installer UI Preview")
    parser.add_argument("--no-open", action="store_true", help="Do not open browser automatically")
    parser.add_argument("--vscode", "--workbench", dest="vscode", action="store_true", help="Serve preview over local HTTP for VS Code built-in browser")
    parser.add_argument("--port", type=int, default=8081, help="Local HTTP port when using --vscode (default: 8081)")
    parser.add_argument("--load-delay", type=float, default=5.0, help="Minimum tweak loading delay in seconds for preview (default: 5.0)")
    parser.add_argument("--docs", "--readme", dest="docs", action="store_true", help="Open a tweak's README documentation modal")
    parser.add_argument("--messages", action="store_true", help="Show example tweak with info and error messages")
    parser.add_argument("--settings", action="store_true", help="Show settings tweak demo")
    parser.add_argument("--settings-warning", action="store_true", help="Show settings warning demo")
    parser.add_argument("--restore", action="store_true", help="Show recovery demo")
    parser.add_argument("--restore-denied", action="store_true", help="Show recovery denied demo")
    parser.add_argument("--system-check", nargs="?", const="legacy_mzd", choices=SYSTEM_CHECK_MODES, metavar="MODE",
                        help="Show the startup system check dialog; MODE is one of: " + ", ".join(SYSTEM_CHECK_MODES) + " (default: legacy_mzd)")
    parser.add_argument("--unsupported-firmware", action="store_true", help="Show a CMU on firmware 74.00.300 (older than 74.00.324): tweaks are unavailable")
    parser.add_argument("--broken-uninstall", action="store_true", help="Show broken uninstall demo")
    parser.add_argument("--keep-config", "--keep-configuration", dest="keep_config", action="store_true", help="Show keep configuration prompt demo")
    parser.add_argument("--contributors", action="store_true", help="Show tweak contributors")
    parser.add_argument("--widescreen", action="store_true", help="Preview with widescreen condensed font and horizontal display scaling")
    parser.add_argument("--out", type=pathlib.Path, help="Custom output path for preview HTML")
    return parser.parse_args()


def read_tweak_readme(tweak_dir):
    for name in ("README.md", "readme.md"):
        candidate = tweak_dir / name
        if candidate.is_file() and not candidate.is_symlink():
            return candidate.read_text(encoding="utf-8")
    return None


def preview_file_uri(html_path):
    resolved = html_path.resolve()
    if is_wsl():
        distro = os.environ.get("WSL_DISTRO_NAME", "Ubuntu")
        return f"file://wsl.localhost/{distro}{resolved}"
    return resolved.as_uri()


def print_banner(title, url):
    width = max(len(title), len(url)) + 4
    print("", flush=True)
    print("╔" + "═" * (width - 2) + "╗", flush=True)
    print(f"║ {title.ljust(width - 4)} ║", flush=True)
    print(f"║ {url.ljust(width - 4)} ║", flush=True)
    print("╚" + "═" * (width - 2) + "╝", flush=True)
    print("", flush=True)


def serve_preview(html_path, port, no_open):
    resolved = html_path.resolve()
    payload = resolved.read_bytes()
    target_name = "/" + resolved.name

    class PreviewHandler(http.server.BaseHTTPRequestHandler):
        def do_GET(self):
            req_path = self.path.split("?", 1)[0]
            if req_path not in ("/", target_name):
                self.send_response(404)
                self.end_headers()
                return
            self.send_response(200)
            self.send_header("Content-Type", "text/html; charset=utf-8")
            self.send_header("Content-Length", str(len(payload)))
            self.send_header("Cache-Control", "no-store")
            self.end_headers()
            self.wfile.write(payload)

        def log_message(self, format, *args):
            pass

    server = http.server.ThreadingHTTPServer(("127.0.0.1", port), PreviewHandler)
    actual_port = server.server_address[1]
    url = f"http://localhost:{actual_port}{target_name}"
    print_banner("Open in VS Code built-in browser:", url)
    print("Press Ctrl+C to stop the preview server.")
    if not no_open:
        browser_cmd = os.environ.get("BROWSER")
        if browser_cmd:
            try:
                subprocess.Popen(
                    [browser_cmd, url],
                    stdin=subprocess.DEVNULL,
                    stdout=subprocess.DEVNULL,
                    stderr=subprocess.DEVNULL,
                )
            except Exception as e:
                print(f"Could not launch VS Code browser ({browser_cmd}): {e}", file=sys.stderr)
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        print("\nStopping preview server.")
    finally:
        server.server_close()


def is_wsl():
    if "WSL_DISTRO_NAME" in os.environ:
        return True
    try:
        return "microsoft" in pathlib.Path("/proc/version").read_text(encoding="utf-8").lower()
    except Exception:
        return False


def open_in_browser(html_path):
    if is_wsl():
        # Try opening via Windows default browser in WSL
        try:
            win_path = subprocess.check_output(
                ["wslpath", "-w", str(html_path)], stderr=subprocess.DEVNULL, text=True
            ).strip()
            # Try powershell Start-Process or explorer.exe
            subprocess.run(
                ["powershell.exe", "-NoProfile", "-NonInteractive", "-Command", f"Start-Process '{win_path}'"],
                stdin=subprocess.DEVNULL,
                stdout=subprocess.DEVNULL,
                stderr=subprocess.DEVNULL,
                check=False,
            )
            return
        except Exception:
            pass

    try:
        webbrowser.open(html_path.resolve().as_uri())
    except Exception as e:
        print(f"Could not automatically launch browser: {e}", file=sys.stderr)


def main():
    args = parse_args()
    if args.settings_warning:
        args.settings = True
    scenarios = [args.docs, args.settings, args.restore, args.restore_denied, args.broken_uninstall, args.messages, args.keep_config, args.system_check]
    if sum(bool(s) for s in scenarios) > 1:
        sys.exit("Error: Choose one preview scenario.")

    repo = pathlib.Path(__file__).resolve().parent.parent
    ui = repo / "usb" / "ui"

    manifests = {}
    readmes = {}
    tweaks_dir = repo / "usb" / "tweaks"
    if tweaks_dir.is_dir():
        for tweak in sorted(tweaks_dir.iterdir()):
            manifest = tweak / "manifest.conf"
            if manifest.is_file():
                manifests[tweak.name] = manifest.read_text(encoding="utf-8")
                readme_text = read_tweak_readme(tweak)
                if readme_text is not None:
                    readmes[tweak.name] = readme_text

    bundle_example = repo / "development" / "examples" / "bundle" / "manifest.conf"
    if bundle_example.is_file():
        manifests["bundle-example"] = bundle_example.read_text(encoding="utf-8")
        readme_text = read_tweak_readme(bundle_example.parent)
        if readme_text is not None:
            readmes["bundle-example"] = readme_text

    patch_example = repo / "development" / "examples" / "patch" / "manifest.conf"
    if patch_example.is_file():
        patch_text = patch_example.read_text(encoding="utf-8")
        manifests["patch-example"] = patch_text
        manifests["patch-example-two"] = (
            patch_text.replace("id=patch-example", "id=patch-example-two")
            .replace("name=Patch Example", "name=Second Patch Example")
        )
        readme_text = read_tweak_readme(patch_example.parent)
        if readme_text is not None:
            readmes["patch-example"] = readme_text
            readmes["patch-example-two"] = readme_text

    settings_example = repo / "development" / "examples" / "settings" / "manifest.conf"
    if settings_example.is_file():
        settings_text = settings_example.read_text(encoding="utf-8")
        if args.contributors:
            settings_text += "\ncontributors=Original author: Example Author; installer integration: Another Developer\n"
            args.settings = True
        manifests["settings-example"] = settings_text
        readme_text = read_tweak_readme(settings_example.parent)
        if readme_text is not None:
            readmes["settings-example"] = readme_text

    manifest_json = json.dumps(manifests, separators=(",", ":")).replace("<", "\\u003c")
    readme_json = json.dumps(readmes, separators=(",", ":")).replace("<", "\\u003c")
    html = (ui / "index-template.html").read_text(encoding="utf-8")
    css = (ui / "style.css").read_text(encoding="utf-8")
    app = (ui / "app.js").read_text(encoding="utf-8")
    mock = (repo / "tools" / "preview-bridge.js").read_text(encoding="utf-8")
    nav = (repo / "tools" / "preview-navigation.js").read_text(encoding="utf-8")

    version_file = repo / "usb" / "VERSION"
    version = version_file.read_text(encoding="utf-8").strip() if version_file.is_file() else "1.0.0"

    font_faces = []
    emu_fonts_dir = repo / "mzd-emu" / "jci" / "fonts"
    for filename, weight, style in (
        ("Tipperary.ttf", "normal", "normal"),
        ("TipperaryBold.ttf", "bold", "normal"),
        ("TipperaryItalic.ttf", "normal", "italic"),
        ("TipperaryBoldItalic.ttf", "bold", "italic"),
    ):
        font_path = emu_fonts_dir / filename
        if font_path.is_file():
            b64 = base64.b64encode(font_path.read_bytes()).decode("ascii")
            font_faces.append(
                "@font-face{"
                "font-family:'Tipperary';"
                f"src:url('data:font/ttf;base64,{b64}') format('truetype');"
                f"font-weight:{weight};font-style:{style};"
                "}"
            )

    fonts_dir = repo / "usb" / "tweaks" / "widescreen" / "assets" / "fonts"
    font_specs = (
        ("Tipperary_ExtraCondensed.ttf", "normal", "normal"),
        ("Tipperary_ExtraCondensed-Bold.ttf", "bold", "normal"),
        ("Tipperary_ExtraCondensed-Italic.ttf", "normal", "italic"),
        ("Tipperary_ExtraCondensed-BoldItalic.ttf", "bold", "italic"),
    )
    for filename, weight, style in font_specs:
        font_path = fonts_dir / filename
        if not font_path.is_file():
            if args.widescreen:
                sys.exit(f"Error: Widescreen font assets not found in {fonts_dir}")
            continue
        b64 = base64.b64encode(font_path.read_bytes()).decode("ascii")
        font_faces.append(
            "@font-face{"
            "font-family:'Tipperary ExtraCondensed';"
            f"src:url('data:font/ttf;base64,{b64}') format('truetype');"
            f"font-weight:{weight};font-style:{style};"
            "}"
        )

    widescreen_css = ""
    if args.widescreen:
        widescreen_css = (
            "html{width:1195px}"
            "body.widescreen{transform:scaleX(1.492537);transform-origin:0 0}"
        )
        html = html.replace("<body>", '<body class="widescreen">', 1)

    extra_css = f"<style>{''.join(font_faces)}{widescreen_css}</style>" if (font_faces or widescreen_css) else ""
    html = html.replace('<link rel="stylesheet" href="style.css">', f"<style>{css}</style>{extra_css}")
    html = html.replace("@INSTALLER_VERSION@", version)
    html = html.replace("@ORIGIN@", "preview").replace("@TOKEN@", "preview")

    broken_demo = "true" if args.broken_uninstall else "false"
    docs_demo = "true" if args.docs else "false"
    settings_demo = "true" if args.settings else "false"
    settings_warning_demo = "true" if args.settings_warning else "false"
    recovery_denied_demo = "true" if args.restore_denied else "false"
    recovery_demo = "true" if (args.restore or args.restore_denied) else "false"
    messages_demo = "true" if args.messages else "false"
    keep_config_demo = "true" if args.keep_config else "false"
    system_check_mode = json.dumps(args.system_check or "")
    unsupported_firmware_demo = "true" if args.unsupported_firmware else "false"

    init_script = (
        f"<script>"
        f"window.previewManifests={manifest_json};"
        f"window.previewReadmes={readme_json};"
        f"window.previewLoadDelay={max(0.0, args.load_delay)};"
        f"window.previewDocsDemo={docs_demo};"
        f"window.previewSettingsDemo={settings_demo};"
        f"window.previewSettingsWarningDemo={settings_warning_demo};"
        f"window.previewBrokenUninstallDemo={broken_demo};"
        f"window.previewRecoveryDemo={recovery_demo};"
        f"window.previewRecoveryDeniedDemo={recovery_denied_demo};"
        f"window.previewMessagesDemo={messages_demo};"
        f"window.previewKeepConfigDemo={keep_config_demo};"
        f"window.previewSystemCheck={system_check_mode};"
        f"window.previewUnsupportedFirmware={unsupported_firmware_demo};"
        f"</script>"
        f"<script>{mock}</script>"
    )
    html = html.replace(
        '<script>window.installerConfig = {origin:"preview",token:"preview"};</script>',
        f'<script>window.installerConfig = {{origin:"preview",token:"preview"}};</script>{init_script}'
    )

    injection = (
        f"<script>{nav}</script>"
        f"<script>{app}</script>"
    )
    html = html.replace('<script src="app.js"></script>', injection)
    html = html.replace("<title>MZD Tweaks</title>", "<title>MZD Tweaks - OFFLINE PREVIEW</title>")

    out_path = args.out or pathlib.Path(tempfile.gettempdir()) / "cmu-tweaks-preview.html"
    out_path.write_text(html, encoding="utf-8")
    print(f"Preview generated: {out_path.resolve()}", flush=True)
    print(f"Open link: {preview_file_uri(out_path)}", flush=True)

    if args.vscode:
        serve_preview(out_path, args.port, args.no_open)
    elif not args.no_open:
        open_in_browser(out_path)


if __name__ == "__main__":
    main()
