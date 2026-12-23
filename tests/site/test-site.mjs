#!/usr/bin/env node
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildSite, prepareOutputDir } from '../../site/build.mjs';
import { LOCALES } from '../../site/src/locales.mjs';
import { githubHeadingId, renderMarkdown } from '../../site/src/markdown.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = path.resolve(__dirname, '../..');

function testOutputDir() {
  const out = fs.mkdtempSync(path.join(os.tmpdir(), 'mzd-site-out-'));
  try {
    // An empty folder is used as it is
    prepareOutputDir(out);
    assert.deepEqual(fs.readdirSync(out), ['.nojekyll']);

    // The pages of an earlier build are removed, the folder itself stays
    fs.mkdirSync(path.join(out, 'wiki'));
    fs.writeFileSync(path.join(out, 'wiki', 'old-page.html'), '');
    prepareOutputDir(out);
    assert.deepEqual(fs.readdirSync(out), ['.nojekyll'], 'An earlier build must be emptied');

    // A folder with files that no build wrote is refused and left as it was
    fs.rmSync(path.join(out, '.nojekyll'));
    fs.writeFileSync(path.join(out, 'notes.txt'), '');
    assert.throws(() => prepareOutputDir(out), /is not empty/);
    assert.deepEqual(fs.readdirSync(out), ['notes.txt'], 'A folder that is not a build must stay untouched');
  } finally {
    fs.rmSync(out, { recursive: true, force: true });
  }
}

function collectHtmlFiles(dir, out = []) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, entry.name);
    if (entry.isDirectory()) collectHtmlFiles(p, out);
    else if (entry.name.endsWith('.html')) out.push(p);
  }
  return out;
}

function testSectionLinks() {
  // Headings of the published wiki with the ids GitHub gave them
  for (const [heading, id] of [
    ['🧭 Quick Navigation', '-quick-navigation'],
    ['MZD Tweaks — Personalize Your Drive', 'mzd-tweaks--personalize-your-drive'],
    ['✅ Compatibility & Firmware Update', '-compatibility--firmware-update'],
    ['2. 📌 Required Firmware Version: `74.00.324`', '2--required-firmware-version-7400324'],
    ['💬 Use [GitHub Discussions](https://github.com/piotrmocko/mzd-v74-tweaks/discussions) for:', '-use-github-discussions-for'],
    // GitHub drops this emoji but keeps its invisible variation selector (U+FE0F)
    [
      '\u26A0\uFE0F MZD-AIO (AIO Tweaks) & Other Tweak Projects Compatibility',
      '\uFE0F-mzd-aio-aio-tweaks--other-tweak-projects-compatibility'
    ]
  ]) {
    assert.equal(githubHeadingId(heading), id, `GitHub id of "${heading}"`);
  }

  // A link written with GitHub's id comes out with the site's id; one that matches no heading is reported.
  // A link copied from GitHub holds the variation selector either percent-encoded or as the character itself.
  const md = [
    '## 💾 Backup & Restore',
    '## \u2699\uFE0F Settings',
    '[right](#-backup--restore), [encoded](#%EF%B8%8F-settings), [typed](#\uFE0F-settings), [wrong](#backup-restore-x)'
  ].join('\n\n');
  const ctx = { base: '', wikiSlugs: new Set(['Page']), slug: 'Page', unknownFragments: [] };
  ctx.anchors = new Map([['Page', renderMarkdown(md, ctx).anchors]]);
  const { html } = renderMarkdown(md, ctx);
  assert.ok(html.includes('<a href="#backup-restore">right</a>'), 'A GitHub heading id must become the site heading id');
  assert.ok(html.includes('<a href="#settings">encoded</a>'), 'A percent-encoded GitHub heading id must be recognised');
  assert.ok(html.includes('<a href="#settings">typed</a>'), 'A GitHub heading id must be recognised with its variation selector');
  assert.ok(html.includes('<a href="#backup-restore-x">wrong</a>'), 'An unknown fragment must stay as written');
  assert.deepEqual(ctx.unknownFragments, ['Page -> Page#backup-restore-x']);
}

function testBuild(base, siteUrl, { googleTagId = '' } = {}) {
  const tmpOut = fs.mkdtempSync(path.join(os.tmpdir(), 'mzd-site-test-'));
  try {
    const stats = buildSite({ out: tmpOut, base, siteUrl, googleTagId });

    const wikiMdCount = fs.readdirSync(path.join(REPO_ROOT, 'wiki'))
      .filter((f) => f.endsWith('.md') && !f.startsWith('_')).length;
    assert.equal(stats.pageCount, wikiMdCount, 'Every non-underscore wiki .md must be rendered');
    assert.ok(stats.tweakCount >= 1, 'Tweaks from wiki/Tweaks.md must be rendered');

    // Check landing page core requirements
    const homeHtml = fs.readFileSync(path.join(tmpOut, 'index.html'), 'utf8');
    for (const required of [
      'MZD Tweaks',
      'Personalize Your Drive',
      'v74.00.324',
      'v74.00.331',
      'v74.00.333',
      'EU',
      'NA',
      '4A / ADR',
      'JP',
      'https://github.com/piotrmocko/mzd-v74-tweaks/releases/latest',
      'MZD-AIO',
      'CC BY-NC-SA 4.0',
      'paid service to install',
      'data-carousel',
      'data-carousel-prev',
      'data-carousel-next',
      'USB MZD Installer'
    ]) {
      assert.ok(homeHtml.includes(required), `Homepage missing required content: ${required}`);
    }
    assert.ok(!homeHtml.includes('class="brand-logo"'), 'Navbar/footer should not render brand-logo img');
    assert.ok(homeHtml.includes('hreflang="pl"'), 'Homepage should advertise Polish alternate link');
    assert.ok(homeHtml.includes('data-lang-select'), 'Homepage should include language dropdown');
    // Verify inline scripts & optional GDPR-gated Google tag configuration
    assert.ok(!/<script(?:\s[^>]*)?>[\s\S]+?<\/script>/i.test(homeHtml), 'Root homepage must not contain inline <script> blocks (avoids AV redirect heuristics)');
    assert.ok(!homeHtml.includes('location.replace'), 'Root homepage must not auto-redirect with location.replace');
    assert.ok(!homeHtml.includes('googletagmanager.com'), 'No Google Tag script may be loaded before explicit user consent');
    if (googleTagId) {
      for (const page of ['index.html', 'wiki/Home/index.html', '404.html']) {
        const pageHtml = fs.readFileSync(path.join(tmpOut, page), 'utf8');
        assert.ok(
          pageHtml.includes(`data-google-tag-id="${googleTagId}"`),
          `${page} must expose data-google-tag-id="${googleTagId}"`
        );
        assert.ok(pageHtml.includes('data-consent-banner'), `${page} must render the GDPR/cookie notice when GOOGLE_TAG_ID is set`);
        assert.ok(pageHtml.includes('data-consent-accept'), `${page} must include an Accept control`);
        assert.ok(pageHtml.includes('data-consent-decline'), `${page} must include a Decline control`);
        assert.ok(pageHtml.includes('data-consent-open'), `${page} must include a footer Cookie settings control`);
        assert.ok(
          pageHtml.indexOf('<footer') < pageHtml.indexOf('data-consent-banner'),
          `${page} must place the GDPR notice at the bottom after the footer`
        );
        assert.ok(
          pageHtml.includes('class="consent-banner is-floating"'),
          `${page} must render the prominent floating banner for undecided visitors`
        );
        assert.ok(!pageHtml.includes('googletagmanager.com'), `${page} must not pre-load Google Tag before consent`);
      }
      assert.ok(
        fs.readFileSync(path.join(tmpOut, 'pl', 'index.html'), 'utf8').includes('Prywatność i pliki cookie analityczne'),
        'Polish homepage must display localized GDPR/cookie notice'
      );
      const enConsentKeys = Object.keys(JSON.parse(fs.readFileSync(path.join(REPO_ROOT, 'site', 'i18n', 'en.json'), 'utf8')).consent);
      for (const loc of LOCALES) {
        const locData = JSON.parse(fs.readFileSync(path.join(REPO_ROOT, 'site', 'i18n', `${loc.code}.json`), 'utf8'));
        assert.ok(locData.consent, `Locale ${loc.code} missing consent block`);
        for (const key of enConsentKeys) {
          assert.ok(
            typeof locData.consent[key] === 'string' && locData.consent[key].trim().length > 0,
            `Locale ${loc.code} missing consent.${key}`
          );
        }
      }
      const css = fs.readFileSync(path.join(tmpOut, 'assets', 'styles.css'), 'utf8');
      const bannerRule = css.match(/\.consent-banner\s*\{[^}]*\}/);
      assert.ok(bannerRule, 'styles.css must define .consent-banner');
      assert.ok(!/position\s*:\s*(?:fixed|sticky)/i.test(bannerRule[0]), 'Resting .consent-banner at the bottom must stay non-sticky');
      const floatingRule = css.match(/\.consent-banner\.is-floating\s*\{[^}]*\}/);
      assert.ok(floatingRule && /position\s*:\s*fixed/i.test(floatingRule[0]), '.consent-banner.is-floating must be fixed/sticky until decided');
    } else {
      for (const page of ['index.html', 'wiki/Home/index.html', '404.html']) {
        const pageHtml = fs.readFileSync(path.join(tmpOut, page), 'utf8');
        assert.ok(!pageHtml.includes('data-google-tag-id'), `${page} must not set data-google-tag-id when unset`);
        assert.ok(!pageHtml.includes('data-consent-banner'), `${page} must not render cookie notice when GOOGLE_TAG_ID is unset`);
        assert.ok(!pageHtml.includes('data-consent-open'), `${page} must not render Cookie settings when GOOGLE_TAG_ID is unset`);
      }
    }

    // hreflang links name the same page in other languages, and only the landing page is translated
    assert.equal(
      (homeHtml.match(/ hreflang="/g) || []).length,
      LOCALES.length + 1,
      'Homepage must link every language and x-default as alternates'
    );
    for (const page of ['wiki/Home/index.html', '404.html']) {
      assert.ok(
        !fs.readFileSync(path.join(tmpOut, page), 'utf8').includes(' hreflang="'),
        `${page} exists in English only and must not link the landing pages as its translations`
      );
    }

    // Verify all 34 locales built cleanly with proper lang & dir attributes
    assert.equal(stats.locales.length, LOCALES.length, `Expected all ${LOCALES.length} locales to be built`);
    for (const loc of LOCALES) {
      const locHtmlPath = loc.code === 'en'
        ? path.join(tmpOut, 'index.html')
        : path.join(tmpOut, loc.code, 'index.html');
      assert.ok(fs.existsSync(locHtmlPath), `Missing built page for locale: ${loc.code}`);
      const locHtml = fs.readFileSync(locHtmlPath, 'utf8');
      // hreflang="<code>" for every language is on the page too, so look at the <html> tag itself
      assert.ok(
        locHtml.includes(`<html lang="${loc.code}" dir="${loc.dir}">`),
        `Locale ${loc.code} must open with <html lang="${loc.code}" dir="${loc.dir}">`
      );
      assert.ok(locHtml.includes('MZD-AIO'), `Locale ${loc.code} missing MZD-AIO warning`);
      assert.ok(locHtml.includes('CC BY-NC-SA 4.0'), `Locale ${loc.code} missing license`);
      assert.ok(locHtml.includes('v74.00.324') && locHtml.includes('v74.00.331') && locHtml.includes('v74.00.333'), `Locale ${loc.code} missing firmware versions`);
      assert.ok(locHtml.includes('data-lang-select'), `Locale ${loc.code} missing language dropdown`);
    }

    // Spot-check Polish localized strings
    const plHtml = fs.readFileSync(path.join(tmpOut, 'pl', 'index.html'), 'utf8');
    assert.ok(plHtml.includes('Spersonalizuj swoją jazdę'), 'Polish homepage missing subtitle');
    assert.ok(plHtml.includes('Odmień swój system multimedialny'), 'Polish homepage missing showcase title');

    // Check MZD-AIO target anchor exists in rendered compatibility wiki page
    const compatHtml = fs.readFileSync(
      path.join(tmpOut, 'wiki', 'Compatibility-and-Firmware-Update', 'index.html'),
      'utf8'
    );
    assert.ok(
      compatHtml.includes('id="mzd-aio-aio-tweaks-other-tweak-projects-compatibility"'),
      'Compatibility page must expose the MZD-AIO heading anchor linked from the homepage'
    );

    // Check search index
    const searchIndex = JSON.parse(fs.readFileSync(path.join(tmpOut, 'search-index.json'), 'utf8'));
    assert.equal(searchIndex.length, wikiMdCount, 'search-index.json must cover all wiki pages');

    // Verify zero broken internal links & zero missing local assets across ALL generated HTML files
    const htmlFiles = collectHtmlFiles(tmpOut);
    assert.ok(htmlFiles.length >= wikiMdCount + 2, 'Expected homepage, 404, and all wiki pages');

    const attrRe = /\b(?:href|src)="([^"]+)"/g;
    const idsByFile = new Map();
    const idsIn = (file) => {
      if (!idsByFile.has(file)) {
        const ids = Array.from(fs.readFileSync(file, 'utf8').matchAll(/\sid="([^"]+)"/g), (found) => found[1]);
        idsByFile.set(file, new Set(ids));
      }
      return idsByFile.get(file);
    };
    const broken = [];
    for (const file of htmlFiles) {
      const html = fs.readFileSync(file, 'utf8');
      let m;
      while ((m = attrRe.exec(html)) !== null) {
        const raw = m[1];
        if (!raw || /^(https?:|mailto:|data:)/i.test(raw)) continue;

        const [urlPath, fragment = ''] = raw.split('#');
        let relPath = urlPath.split('?')[0];
        // GitHub Pages serves the site under the base path, so a link from the domain root misses it
        if (base && relPath.startsWith('/') && !relPath.startsWith(`${base}/`)) {
          broken.push(`${path.relative(tmpOut, file)} -> ${raw} (not under the base path ${base})`);
          continue;
        }
        if (base && relPath.startsWith(base)) {
          relPath = relPath.slice(base.length);
        }
        relPath = relPath.replace(/^\/+/, '');

        // A bare "#fragment" points into the page it is on
        let target = urlPath ? path.join(tmpOut, relPath) : file;
        if (urlPath && (relPath === '' || relPath.endsWith('/'))) {
          target = path.join(tmpOut, relPath, 'index.html');
        }
        if (!fs.existsSync(target)) {
          broken.push(`${path.relative(tmpOut, file)} -> ${raw} (expected ${path.relative(tmpOut, target)})`);
        } else if (fragment && !idsIn(target).has(fragment)) {
          broken.push(`${path.relative(tmpOut, file)} -> ${raw} (no id "${fragment}" in ${path.relative(tmpOut, target)})`);
        }
      }
    }
    assert.deepEqual(broken, [], `Broken internal links/assets found:\n${broken.join('\n')}`);
    console.log(`PASS base="${base}" (${htmlFiles.length} HTML files, ${stats.tweakCount} tweaks, 0 broken links)`);
  } finally {
    fs.rmSync(tmpOut, { recursive: true, force: true });
  }
}

testSectionLinks();
testBuild('/mzd-v74-tweaks', 'https://piotrmocko.github.io/mzd-v74-tweaks');
testBuild('', 'https://mzdtweaks.com', { googleTagId: 'GTM-TEST123' });
assert.throws(
  () => testBuild('', 'https://mzdtweaks.com', { googleTagId: 'bad"><script>' }),
  /Invalid GOOGLE_TAG_ID/
);
testOutputDir();
