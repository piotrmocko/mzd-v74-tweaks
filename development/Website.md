# Website build and local preview

The project website lives under `site/` (outside `usb/`) and is published
natively to GitHub Pages by `.github/workflows/pages.yml`. It uses zero external
npm dependencies and runs on Node.js 22 (included in the repository's CI Docker
image `mzd-tweaks-test:ubuntu`).

## Source layout

- `site/build.mjs` — static site generator CLI (`--out`, `--base`, `--site-url`, optional `--google-tag-id` or `GOOGLE_TAG_ID` env var).
- `site/i18n/<code>.json` — landing-page copy and UI labels, one file per language; `en.json` is the source for the others.
- `site/src/locales.mjs` — the languages of the language menu, with their names and text direction.
- `site/assets/hero-bg.jpg` — text-free hero background plate overlaid with real HTML typography.
- `site/src/home.mjs` — landing page template (hero, interactive showcase, compatibility & MZD-AIO warning, tweak explorer, quick start, license).
- `site/src/markdown.mjs`, `site/src/layout.mjs`, `site/src/icons.mjs` — embedded `/wiki/` renderer, monochrome SVG icons, and shared layout.
- `site/src/styles.css`, `site/src/site.js` — Mazda Crimson Red stylesheet and client interactivity (language menu, showcase tabs and carousel, tweak filter, wiki search, lightbox).
- Generated discovery files — `sitemap.xml`, `robots.txt`, `llms.txt`, `wiki/llms.txt`, `index.md`, and `wiki/<Slug>.md` (plus `wiki/index.md`) are emitted at build time alongside `<link rel="alternate" type="text/markdown">` links and homepage `SoftwareApplication` JSON-LD.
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

Local preview URLs (`127.0.0.1`, `localhost`, and `[::1]`) display the
GDPR/cookie notice by default even without `GOOGLE_TAG_ID`, so you can inspect
and interact with the banner locally without loading Google Tag Manager or
sending any requests to Google.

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

The landing page is built once for every `site/i18n/<code>.json` file. English
is the page at the site root, every other language is at `/<code>/` (for example
`/pl/`), and the language menu links them together. The `/wiki/` pages and the
404 page are in English only.

To add a language:

1. Copy `site/i18n/en.json` to `site/i18n/<code>.json` and set `meta.lang` to
   `<code>`.
2. Translate the text. Leave ids, icon names, image paths, wiki page names and
   links as they are, the page and its scripts look them up by these values.
3. Add the language to `site/src/locales.mjs`. This gives it its name and place
   in the language menu and its text direction (`dir: 'rtl'` for a language
   written from right to left).

When text is added to `en.json`, add it to the other files as well. The build
does not fall back to English: a missing text shows as `undefined` on that
language's page, and a missing group of texts stops the build.

## Publishing on GitHub Pages

`.github/workflows/pages.yml` builds and deploys the website automatically via
GitHub Actions (`actions/deploy-pages`) on pushes to `main` touching `site/**`,
`wiki/**`, `README.md`, `usb/VERSION`, or `.github/workflows/pages.yml`, as well
as on manual `workflow_dispatch`. It runs the website checks first and publishes
nothing when they fail. The same checks run on every pull request to
`development`, in the `website` job of `.github/workflows/validate-tweaks.yml`.

One-time repository setup: in GitHub, open **Settings > Pages > Build and
deployment > Source** and choose **GitHub Actions**, then set **Custom
domain** to `mzdtweaks.com` and enable **Enforce HTTPS** once DNS verifies.
Because `pages.yml` reads `base_path` and `origin` from
`actions/configure-pages`, the same workflow works for both
`https://mzdtweaks.com/` and `https://piotrmocko.github.io/mzd-v74-tweaks/`
with no code changes.

To enable Google Analytics / Google Tag without hardcoding the ID in the
repository, open **Settings > Secrets and variables > Actions > Variables**
and add a repository variable named `GOOGLE_TAG_ID` (for example
`GTM-XXXXXXX`). When set, every page loads `assets/consent-init.js` directly
before the Google tag in `<head>` so Google Tag verification passes while
Google Consent Mode v2 defaults `analytics_storage` (and all ad storage) to
`denied` until the visitor clicks **Accept analytics**. The site displays a
prominent sticky GDPR/cookie banner at the bottom until the visitor chooses
**Accept analytics** or **Decline**, and keeps the non-sticky consent controls
at the bottom of the page (plus a footer **Cookie settings** button) so consent
can be withdrawn anytime. On non-local builds when `GOOGLE_TAG_ID` is unset,
no tracking script and no cookie notice are emitted. Local preview builds
(`--site-url` pointing to `127.0.0.1`, `localhost`, or `[::1]`) still show the
cookie notice UI by default with no `data-google-tag-id` and no network requests
to Google.
