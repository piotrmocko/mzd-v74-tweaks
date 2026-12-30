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
      'v74.00.332',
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
    // Only the last matrix row (CH region) is unsupported.
    const { matrix } = JSON.parse(fs.readFileSync(path.join(REPO_ROOT, 'site', 'i18n', 'en.json'), 'utf8')).compatibility;
    assert.equal(homeHtml.split('status-pill status-ok').length - 1, matrix.length - 1, 'Every supported firmware row must be marked as supported');
    assert.ok(!homeHtml.includes('class="brand-logo"'), 'Navbar/footer should not render brand-logo img');
    assert.ok(homeHtml.includes('hreflang="pl"'), 'Homepage should advertise Polish alternate link');
    assert.ok(homeHtml.includes('data-lang-select'), 'Homepage should include language dropdown');
    assert.ok(homeHtml.includes('data-lang-hint'), 'Homepage should include non-redirecting language suggestion container');
    const siteJs = fs.readFileSync(path.join(tmpOut, 'assets', 'site.js'), 'utf8');
    assert.ok(!siteJs.includes('location.replace'), 'site.js must not auto-redirect with location.replace');
    assert.ok(siteJs.includes('data-lang-hint'), 'site.js must wire up the non-redirecting language suggestion');
    // Verify inline scripts, structured data, & optional GDPR-gated Google tag configuration
    const scriptTags = Array.from(homeHtml.matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script>/gi));
    const jsonLdScripts = scriptTags.filter((m) => /type="application\/ld\+json"/i.test(m[1]));
    const executableInlineScripts = scriptTags.filter(
      (m) => !/type="application\/ld\+json"/i.test(m[1]) && m[2].trim().length > 0
    );
    assert.equal(executableInlineScripts.length, 0, 'Root homepage must not contain executable inline <script> blocks (avoids AV redirect heuristics)');
    assert.equal(jsonLdScripts.length, 1, 'English homepage must include one application/ld+json block');
    const jsonLd = JSON.parse(jsonLdScripts[0][2]);
    const expectedVersion = fs.readFileSync(path.join(REPO_ROOT, 'usb', 'VERSION'), 'utf8').trim();
    assert.equal(jsonLd['@type'], 'SoftwareApplication');
    assert.equal(jsonLd.softwareVersion, expectedVersion);
    assert.equal(jsonLd.offers?.price, '0');
    assert.ok(jsonLd.keywords && jsonLd.keywords.includes('Mazda Connect Gen 1'), 'JSON-LD must include keywords');
    assert.ok(Array.isArray(jsonLd.sameAs) && jsonLd.sameAs.some((u) => u.includes('github.com/piotrmocko/mzd-v74-tweaks')), 'JSON-LD must link GitHub repo in sameAs');
    assert.ok(homeHtml.includes('<meta name="keywords"'), 'English homepage must include meta keywords');
    assert.ok(!homeHtml.includes('location.replace'), 'Root homepage must not auto-redirect with location.replace');
    const isLocalPreview = /^https?:\/\/(?:127\.0\.0\.1|localhost|\[::1\])(?::|\/|$)/i.test(siteUrl);
    if (googleTagId || isLocalPreview) {
      const consentInitJs = fs.readFileSync(path.join(tmpOut, 'assets', 'consent-init.js'), 'utf8');
      assert.ok(consentInitJs.includes("gtag('consent', 'default'"), 'consent-init.js must initialize Google Consent Mode v2 defaults');
      assert.ok(consentInitJs.includes("analytics_storage: granted ? 'granted' : 'denied'"), 'consent-init.js must default analytics_storage to denied until granted');
      assert.ok(consentInitJs.includes("ad_storage: 'denied'"), 'consent-init.js must keep ad_storage denied');

      for (const page of ['index.html', 'wiki/Home/index.html', '404.html']) {
        const pageHtml = fs.readFileSync(path.join(tmpOut, page), 'utf8');
        if (googleTagId) {
          const expectedTagSrc = /^GTM-/i.test(googleTagId)
            ? `https://www.googletagmanager.com/gtm.js?id=${googleTagId}`
            : `https://www.googletagmanager.com/gtag/js?id=${googleTagId}`;
          const initScriptTag = `<script src="${base}/assets/consent-init.js" data-google-tag-id="${googleTagId}"></script>`;
          const gtmScriptTag = `<script async src="${expectedTagSrc}"></script>`;
          assert.ok(
            pageHtml.includes(`data-google-tag-id="${googleTagId}"`),
            `${page} must expose data-google-tag-id="${googleTagId}"`
          );
          assert.ok(pageHtml.includes(initScriptTag), `${page} must load consent-init.js in <head>`);
          assert.ok(pageHtml.includes(gtmScriptTag), `${page} must load Google Tag script in <head> for tag verification`);
          assert.ok(
            pageHtml.indexOf('<head>') < pageHtml.indexOf(initScriptTag) &&
            pageHtml.indexOf(initScriptTag) < pageHtml.indexOf(gtmScriptTag) &&
            pageHtml.indexOf(gtmScriptTag) < pageHtml.indexOf('</head>'),
            `${page} must load consent-init.js before Google Tag inside <head>`
          );
        } else {
          assert.ok(!pageHtml.includes('data-google-tag-id'), `${page} must not set data-google-tag-id in local preview without GOOGLE_TAG_ID`);
          assert.ok(!pageHtml.includes('googletagmanager.com'), `${page} must not load Google Tag in local preview without GOOGLE_TAG_ID`);
          assert.ok(!pageHtml.includes('consent-init.js'), `${page} must not load consent-init.js in local preview without GOOGLE_TAG_ID`);
        }
        assert.ok(pageHtml.includes('data-consent-banner'), `${page} must render the GDPR/cookie notice when GOOGLE_TAG_ID is set or on local preview`);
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
        assert.ok(!pageHtml.includes('googletagmanager.com'), `${page} must not load Google Tag when unset`);
        assert.ok(!pageHtml.includes('consent-init.js'), `${page} must not load consent-init.js when unset`);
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
      const pageHtml = fs.readFileSync(path.join(tmpOut, page), 'utf8');
      assert.ok(
        !pageHtml.includes(' hreflang="'),
        `${page} exists in English only and must not link the landing pages as its translations`
      );
      assert.ok(
        !pageHtml.includes('data-lang-hint'),
        `${page} exists in English only and must not render the language suggestion bar`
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
      assert.ok(locHtml.includes('v74.00.324') && locHtml.includes('v74.00.331') && locHtml.includes('v74.00.332') && locHtml.includes('v74.00.333'), `Locale ${loc.code} missing firmware versions`);
      assert.ok(locHtml.includes('data-lang-select'), `Locale ${loc.code} missing language dropdown`);
    }

    // Spot-check Polish localized strings
    const plHtml = fs.readFileSync(path.join(tmpOut, 'pl', 'index.html'), 'utf8');
    assert.ok(plHtml.includes('Spersonalizuj swoją jazdę'), 'Polish homepage missing subtitle');
    assert.ok(plHtml.includes('Odmień swój system multimedialny'), 'Polish homepage missing showcase title');
    assert.ok(!plHtml.includes('application/ld+json'), 'Non-English homepages should not emit English JSON-LD');
    assert.ok(!plHtml.includes('type="text/markdown"'), 'Non-English homepages should not advertise English index.md');

    // Check heading hierarchy (no H1 -> H3 skip on homepage, no footer <h4>)
    const pillarsSection = homeHtml.match(/<section class="pillars-section">([\s\S]*?)<\/section>/i);
    assert.ok(
      pillarsSection && /<h2\b/i.test(pillarsSection[1]) && !/<h3\b/i.test(pillarsSection[1]),
      'Pillar cards must use <h2> rather than <h3>'
    );
    assert.ok(!homeHtml.includes('<h4>Guide</h4>') && !homeHtml.includes('<h4>Project</h4>'), 'Footer headings must not use <h4>');
    const homeHeadingLevels = Array.from(homeHtml.matchAll(/<h([1-6])\b/gi), (m) => Number(m[1]));
    assert.equal(homeHeadingLevels[0], 1, 'Homepage must start with <h1>');
    for (let i = 1; i < homeHeadingLevels.length; i++) {
      assert.ok(
        homeHeadingLevels[i] <= homeHeadingLevels[i - 1] + 1,
        `Homepage heading level skipped from H${homeHeadingLevels[i - 1]} to H${homeHeadingLevels[i]}`
      );
    }

    // Check robots.txt & sitemap.xml
    const robotsTxt = fs.readFileSync(path.join(tmpOut, 'robots.txt'), 'utf8');
    assert.ok(robotsTxt.includes(`Sitemap: ${siteUrl}/sitemap.xml`), 'robots.txt must advertise sitemap.xml');
    const sitemapXml = fs.readFileSync(path.join(tmpOut, 'sitemap.xml'), 'utf8');
    assert.ok(sitemapXml.includes('<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">'), 'sitemap.xml must be valid urlset');
    assert.ok(sitemapXml.includes(`<loc>${siteUrl}/</loc>`), 'sitemap.xml must include root homepage');
    assert.ok(sitemapXml.includes(`<loc>${siteUrl}/pl/</loc>`), 'sitemap.xml must include locale homepages');
    assert.ok(sitemapXml.includes(`<loc>${siteUrl}/wiki/Home/</loc>`), 'sitemap.xml must include wiki pages');
    assert.ok(/<lastmod>\d{4}-\d{2}-\d{2}<\/lastmod>/.test(sitemapXml), 'sitemap.xml entries must include lastmod dates');

    // Check llms.txt and wiki/llms.txt
    const llmsTxt = fs.readFileSync(path.join(tmpOut, 'llms.txt'), 'utf8');
    assert.ok(llmsTxt.startsWith('# '), 'llms.txt must start with a markdown heading');
    assert.ok(llmsTxt.length < 30000, 'llms.txt must stay under 30,000 characters');
    assert.ok(llmsTxt.includes('## When to Use MZD Tweaks'), 'llms.txt must include when-to-use guidance');
    assert.ok(llmsTxt.includes('AGENTS.md'), 'llms.txt must link to AGENTS.md');
    assert.ok(llmsTxt.includes(`${siteUrl}/wiki/llms.txt`), 'llms.txt must link to wiki/llms.txt');
    const wikiLlmsTxt = fs.readFileSync(path.join(tmpOut, 'wiki', 'llms.txt'), 'utf8');
    assert.ok(wikiLlmsTxt.startsWith('# '), 'wiki/llms.txt must start with a markdown heading');
    assert.ok(wikiLlmsTxt.length < 30000, 'wiki/llms.txt must stay under 30,000 characters');
    assert.ok(wikiLlmsTxt.includes(`${siteUrl}/wiki/Tweaks.md`), 'wiki/llms.txt must link to wiki markdown twins');

    // Check markdown twins (.md)
    const indexMd = fs.readFileSync(path.join(tmpOut, 'index.md'), 'utf8');
    assert.ok(indexMd.startsWith('# '), 'index.md must start with a top-level heading');
    const wikiIndexMd = fs.readFileSync(path.join(tmpOut, 'wiki', 'index.md'), 'utf8');
    assert.ok(wikiIndexMd.startsWith('# '), 'wiki/index.md must start with a top-level heading');
    const wikiMdFiles = fs.readdirSync(path.join(REPO_ROOT, 'wiki')).filter((f) => f.endsWith('.md') && !f.startsWith('_'));
    for (const file of wikiMdFiles) {
      const copied = fs.readFileSync(path.join(tmpOut, 'wiki', file), 'utf8');
      assert.ok(copied.startsWith('# '), `wiki/${file} must start with a top-level heading`);
    }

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
    const mdAltRe = /<link\s+rel="alternate"\s+type="text\/markdown"\s+href="([^"]+)"/gi;
    for (const file of htmlFiles) {
      const html = fs.readFileSync(file, 'utf8');
      let mdMatch;
      while ((mdMatch = mdAltRe.exec(html)) !== null) {
        const href = mdMatch[1];
        assert.ok(href.startsWith(`${siteUrl}/`), `${path.relative(tmpOut, file)} markdown alternate must use siteUrl: ${href}`);
        const mdRel = href.slice(siteUrl.length).replace(/^\/+/, '');
        const mdTarget = path.join(tmpOut, mdRel);
        assert.ok(fs.existsSync(mdTarget), `${path.relative(tmpOut, file)} markdown alternate missing: ${mdTarget}`);
        assert.ok(fs.readFileSync(mdTarget, 'utf8').startsWith('# '), `markdown alternate must start with heading: ${mdRel}`);
      }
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
testBuild('', 'http://127.0.0.1:4173');
testBuild('', 'https://mzdtweaks.com', { googleTagId: 'GTM-TEST123' });
assert.throws(
  () => testBuild('', 'https://mzdtweaks.com', { googleTagId: 'bad"><script>' }),
  /Invalid GOOGLE_TAG_ID/
);
testOutputDir();
