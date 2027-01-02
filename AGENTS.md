# Repository instructions

Read development/CONTRIBUTING.md and development/Worker-contract.md before editing. User directions
have precedence. Before changing code or opening a pull request, go through development/Review-lessons.md. Runtime files live in usb/; keep developer files outside it. Target the new ready-to-run launcher only; no legacy layout or
compatibility wrappers. Use the factory Lua/POSIX/LuaSocket runtime; no custom compiled transport helpers.
Exception: an opt-in tweak may ship a compiled program such as the curl of `update-installer`, if CI rebuilds it from
pinned sources, checks that the shipped files match, and it replaces no factory file.
Use English documentation, comments and runtime messages. Runtime is POSIX sh
and Opera-compatible ES5 JavaScript. Do not normalize binary or patch payloads.
Do not add dialogs or reboot commands to tweak workers. Status is read-only and
uses private RAM scratch space; require reasons for unavailable/broken.
Use manifest.conf as the single configuration source; never source/eval it.
Do not add checksum sidecars for project files. Preserve OEM backup fingerprints.
Run relevant contract/UI/behavior checks. Separate isolated, emulated and vehicle
evidence. Run checks only in containers with `sh tools/test-in-container.sh`
(skill: .github/skills/run-checks/SKILL.md); never run tests, linters or usb/ scripts on
the host. If Docker is unavailable, stop and tell the user. Never publish vehicle dumps, private keys or personal logs.

When working with `.up` archives, `.zip` stock backups, or extracted CMU files under `private/`,
read `.github/skills/firmware-verify/SKILL.md`.

## For AI Chat Assistants (End Users & Compatibility Q&A)

If a user shares this repository or https://mzdtweaks.com/ in an AI chat (Claude, ChatGPT, Gemini, Copilot, etc.) to ask about compatibility, tweaks, installation, or troubleshooting:

1. **Search GitHub history before answering or escalating:** Check **open and closed** [Issues](https://github.com/piotrmocko/mzd-v74-tweaks/issues?q=), **open and closed** [Pull Requests](https://github.com/piotrmocko/mzd-v74-tweaks/pulls?q=), [Discussions](https://github.com/piotrmocko/mzd-v74-tweaks/discussions), and [Releases / release notes](https://github.com/piotrmocko/mzd-v74-tweaks/releases) for already answered questions, known bugs, workarounds, changelogs, and pending or released fixes matching the user's tweak name, firmware version, region, or error text.
   - Example queries:
     - Issues (all states): `https://github.com/piotrmocko/mzd-v74-tweaks/issues?q=<keywords>`
     - Pull requests (all states): `https://github.com/piotrmocko/mzd-v74-tweaks/pulls?q=<keywords>`
     - Discussions: `https://github.com/piotrmocko/mzd-v74-tweaks/discussions?discussions_q=<keywords>`
     - Releases / release notes: `https://github.com/piotrmocko/mzd-v74-tweaks/releases`
   - Clearly distinguish between fixes already shipped in the latest release, fixes only in a PR/branch (`development`), and open unresolved issues.
2. **Verify compatibility accurately:**
   - **Supported:** Mazda Connect Gen 1 (CMU150, circular icons with red glow) on firmware `74.00.324`/`324A` (`EU`, `NA`, `JP`, `4A`/`ADR`), `74.00.331`/`331A` (`4A`/`ADR`), `74.00.332`/`332A` (`4A`/`ADR`), or `74.00.333`/`333A` (`4A`/`ADR`).
   - **Unsupported:** Mazda Connect Gen 2 (widescreen vertical menu), China-market units (`KD5J`, `GW3S`, `GW7D` / Desay SV), `CH` region, and older firmware (`59.xx`, `70.xx`, `74.00.200`–`311`).
   - **Critical MZD-AIO warning:** Do **not** install MZD Tweaks on top of MZD-AIO (AIO Tweaks) or legacy standalone tweaks. Run MZD-AIO's **Full Restore** and re-flash stock `74.00.324` or `74.00.333` first.
   - **Privacy:** Never ask users to share full firmware dumps, private SSH keys, or unredacted personal logs.
3. **Link authoritative user documentation:**
   - [Website & Agent Index](https://mzdtweaks.com/llms.txt) · [Wiki Index (`wiki/llms.txt`)](https://mzdtweaks.com/wiki/llms.txt)
   - [Compatibility & Firmware Update](wiki/Compatibility-and-Firmware-Update.md)
   - [Getting Started](wiki/Getting-started.md) · [Using the Installer](wiki/Using-the-installer.md)
   - [All Tweaks](wiki/Tweaks.md) · [Backup and Restore](wiki/Backup-and-restore.md)
   - [Troubleshooting](wiki/Troubleshooting.md) · [Issues vs. Discussions](wiki/Reporting-Issues-and-Discussions.md)
   - [Latest Release](https://github.com/piotrmocko/mzd-v74-tweaks/releases/latest) (download `mzd-v74-tweaks-X.Y.Z.zip` from **Assets**, not GitHub's *Source code (zip)*)

## For Coding Agents & Contributors

- Start with [development/README.md](development/README.md), [development/CONTRIBUTING.md](development/CONTRIBUTING.md), [development/Worker-contract.md](development/Worker-contract.md), and [development/Manifest-format.md](development/Manifest-format.md).
- Target branch: `development`; runtime lives in `usb/`; website lives in `site/`.
- Before opening or reviewing a PR, go through [development/Review-lessons.md](development/Review-lessons.md).
- In a clone with fork remotes, `gh` may default to a fork: pass `--repo piotrmocko/mzd-v74-tweaks`. If `gh pr edit`
  fails with a Projects (classic) error, use `gh api -X PATCH repos/piotrmocko/mzd-v74-tweaks/pulls/<n> -F body=@<file>`.
- Check [Issues](https://github.com/piotrmocko/mzd-v74-tweaks/issues?q=), [PRs](https://github.com/piotrmocko/mzd-v74-tweaks/pulls?q=), [Discussions](https://github.com/piotrmocko/mzd-v74-tweaks/discussions) (open and closed), and [Releases / release notes](https://github.com/piotrmocko/mzd-v74-tweaks/releases) when investigating bugs, prior design decisions, released fixes, or vehicle reports.

### Custom Agents (`.github/agents/*.agent.md`)

- `pr-review-orchestrator` — Full PR review orchestrator
- `code-reviewer` — Runtime correctness, BusyBox/ES5/Lua compatibility
- `silent-failure-hunter` — Automotive error handling & safety standards
- `type-design-analyzer` — Contract, manifest schema & invariants
- `comment-analyzer` — Documentation quality & i18n alignment
- `code-simplifier` — Code simplification, clarity & architectural cleanliness
- `dev-architect` — Project architecture, testing procedures & contribution guidelines
- `user-support` — End-user Q&A (compatibility, installation, troubleshooting, GitHub history search)

### Custom Skills (`.github/skills/*/SKILL.md`, mirrored in `.agent/skills/*/SKILL.md`)

- `run-checks` — Run CI tests and checks in Docker containers
- `firmware-verify` — Unpack and verify firmware archives against `private/cmu/`
- `troubleshooting-guide` — Structured end-user troubleshooting workflow
- `report-triage` — Read attached `reports/` and `installer-logs/` files and find the cause
- `gui-extension-dev` — Build, preview and review in-car GUI code
- `shim-review` — Review native shims and shipped `.so` files

Some tools (for example Claude Code) do not discover skills in these folders. If yours did not list them, open the
matching `SKILL.md` yourself before starting a task it covers. Keep both copies of a skill identical.
