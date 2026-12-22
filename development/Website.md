# Website build and local preview

The project website lives under `site/` (outside `usb/`) and is published
natively to GitHub Pages by `.github/workflows/pages.yml`. It uses zero external
npm dependencies and runs on Node.js 22 (included in the repository's CI Docker
image `mzd-tweaks-test:ubuntu`).

## Source layout

- `site/build.mjs` — static site generator CLI (`--out`, `--base`, `--site-url`, `--lang`).
- `site/i18n/en.json` — plain-English landing-page copy and UI labels (structured for future translations).
- `site/assets/hero-bg.jpg` — text-free hero background plate overlaid with real HTML typography.
- `site/src/home.mjs` — landing page template (hero, interactive showcase, compatibility & MZD-AIO warning, tweak explorer, quick start, license).
- `site/src/markdown.mjs`, `site/src/layout.mjs`, `site/src/icons.mjs` — embedded `/wiki/` renderer, monochrome SVG icons, and shared layout.
- `site/src/styles.css`, `site/src/site.js` — Mazda Crimson Red stylesheet and client interactivity (Before/After sliders, tabs, tweak filter, wiki search, lightbox).
- `wiki/` — single source of truth for all embedded `/wiki/` pages (`wiki/*.md`), sidebar (`wiki/_Sidebar.md`), tweak explorer (`wiki/Tweaks.md`), and screenshots (`wiki/images/`).
- `site/_site/` — gitignored local build output (never commit generated HTML).

## Run automated website checks

Run the site test suite inside the repository's Docker container:

```sh
sh tools/test-in-container.sh run node tests/site/test-site.mjs
```

This builds the site into a temporary directory inside the container for both
`/mzd-v74-tweaks` and root (`""`) base paths and checks that every `wiki/*.md`
page, all tweaks, `search-index.json`, required firmware/region/MZD-AIO
content, and every internal link and image resolve without errors. A link must
also start with the base path, and its `#section` must exist on the page it
points to.

## Section links in the wiki

`wiki/` is published twice, as the GitHub Wiki and as the website's `/wiki/`
pages, and the two give headings different ids. Write a section link with the
id GitHub gives the heading (copy it from the heading's link on GitHub), for
example `Tweak-Restore-System#-what-survives-restore-system--reinstall`. The
build replaces it with the shorter id the website uses, so the link works in
both places. The build stops when a section link matches no heading, and names
the link.

GitHub drops emoji and punctuation from the heading but keeps the spaces around
them as hyphens, which is where the leading `-` and the `--` come from. A few
emoji (such as ⚠️ and ⚙️) also leave an invisible character in the id, which a
copied link shows as `%EF%B8%8F`. Copy such a link from GitHub instead of typing
it.

## Preview locally in a browser

The commands below reuse the `mzd-tweaks-test:ubuntu` Docker image (if you have
not built it yet, run the test command above once first) so no host Node.js or
Python installation is required.

### Root preview (`http://127.0.0.1:4173/`)

```sh
docker run --rm -p 127.0.0.1:4173:4173 --read-only \
  --tmpfs /tmp:rw,size=256m \
  -v "$PWD:/repo:ro" -w /repo mzd-tweaks-test:ubuntu \
  sh -c 'node site/build.mjs --out /tmp/site --base "" --site-url http://127.0.0.1:4173 && python3 -m http.server 4173 --bind 0.0.0.0 --directory /tmp/site'
```

Open `http://127.0.0.1:4173/` in your browser. Press `Ctrl+C` to stop the preview server.

### GitHub Pages subpath preview (`http://127.0.0.1:4173/mzd-v74-tweaks/`)

To verify subpath links identically to `https://piotrmocko.github.io/mzd-v74-tweaks/`:

```sh
docker run --rm -p 127.0.0.1:4173:4173 --read-only \
  --tmpfs /tmp:rw,size=256m \
  -v "$PWD:/repo:ro" -w /repo mzd-tweaks-test:ubuntu \
  sh -c 'node site/build.mjs --out /tmp/web/mzd-v74-tweaks --base /mzd-v74-tweaks --site-url http://127.0.0.1:4173/mzd-v74-tweaks && python3 -m http.server 4173 --bind 0.0.0.0 --directory /tmp/web'
```

Open `http://127.0.0.1:4173/mzd-v74-tweaks/` in your browser.

### Export static files to `site/_site/`

If you want to inspect the generated HTML/CSS/JS files on disk:

```sh
mkdir -p site/_site
docker run --rm --read-only --user "$(id -u):$(id -g)" \
  -v "$PWD:/repo:ro" -v "$PWD/site/_site:/out:rw" -w /repo mzd-tweaks-test:ubuntu \
  node site/build.mjs --out /out --base "" --site-url http://127.0.0.1:4173
```

The build empties the `--out` folder before it writes the site. To keep a
mistyped `--out` from deleting other files, it stops when the folder holds
files but no `.nojekyll`, the file every build of the site leaves there.

## Translations (i18n)

All landing-page copy and navigation strings live in `site/i18n/en.json`. To
prepare another language later, copy `site/i18n/en.json` to
`site/i18n/<lang>.json`, translate the string values (updating `meta.lang`), and
build with `--lang <lang>`.

## Publishing on GitHub Pages

`.github/workflows/pages.yml` builds and deploys the website automatically via
GitHub Actions (`actions/deploy-pages`) on pushes to `main` touching `site/**`,
`wiki/**`, `README.md`, `usb/VERSION`, or `.github/workflows/pages.yml`, as well
as on manual `workflow_dispatch`.

One-time repository setup: in GitHub, open **Settings > Pages > Build and
deployment > Source** and choose **GitHub Actions**. Because `pages.yml` reads
`base_path` and `origin` from `actions/configure-pages`, the same workflow works
for both `https://piotrmocko.github.io/mzd-v74-tweaks/` and any future custom or
organization root domain with no code changes.
