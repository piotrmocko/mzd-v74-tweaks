#!/usr/bin/env node
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { renderMarkdown } from './src/markdown.mjs';
import { parseSidebar, renderWikiPage, renderShell, REPO_URL, RELEASES_LATEST_URL, DISCUSSIONS_URL, ISSUES_URL } from './src/layout.mjs';
import { parseTweaksFromWiki, renderHomePage } from './src/home.mjs';
import { stripEmojis } from './src/icons.mjs';
import { LOCALES } from './src/locales.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = path.resolve(__dirname, '..');

function parseArgs(argv) {
  const opts = {
    out: path.join(__dirname, '_site'),
    base: '',
    siteUrl: 'https://mzdtweaks.com',
    googleTagId: process.env.GOOGLE_TAG_ID || ''
  };
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === '--out' && argv[i + 1]) opts.out = path.resolve(argv[++i]);
    else if (arg === '--base' && argv[i + 1] !== undefined) opts.base = argv[++i];
    else if (arg === '--site-url' && argv[i + 1]) opts.siteUrl = argv[++i];
    else if (arg === '--google-tag-id' && argv[i + 1] !== undefined) opts.googleTagId = argv[++i];
  }
  opts.base = opts.base.replace(/\/+$/, '');
  opts.siteUrl = opts.siteUrl.replace(/\/+$/, '');
  opts.googleTagId = opts.googleTagId.trim();
  return opts;
}

function copyDir(src, dest) {
  fs.mkdirSync(dest, { recursive: true });
  for (const entry of fs.readdirSync(src, { withFileTypes: true })) {
    const srcPath = path.join(src, entry.name);
    const destPath = path.join(dest, entry.name);
    if (entry.isDirectory()) {
      copyDir(srcPath, destPath);
    } else {
      fs.copyFileSync(srcPath, destPath);
    }
  }
}

// Empties the output folder for a new build. The folder itself stays: it can be a mounted folder
// (see "Export static files" in development/Website.md), and a mounted folder cannot be removed.
// A folder that holds files but no .nojekyll was not written by this build, so it is refused:
// a mistyped --out must not delete someone's files.
export function prepareOutputDir(out) {
  fs.mkdirSync(out, { recursive: true });
  const entries = fs.readdirSync(out);
  if (entries.length > 0 && !entries.includes('.nojekyll')) {
    throw new Error(`${out} is not empty and is not an earlier build of the site (it has no .nojekyll). Empty it or pass another --out folder.`);
  }
  for (const entry of entries) {
    fs.rmSync(path.join(out, entry), { recursive: true, force: true });
  }
  // GitHub Pages serves the files as they are when it finds .nojekyll. Written first, it also marks
  // the folder as a build, so a build that failed halfway can be run again.
  fs.writeFileSync(path.join(out, '.nojekyll'), '', 'utf8');
}

function extractTitle(mdText, fallbackSlug) {
  const m = mdText.match(/^#\s+(.+)$/m);
  if (m) return stripEmojis(m[1]).replace(/[`*_~]/g, '').trim();
  return fallbackSlug.replace(/-/g, ' ');
}

function extractExcerpt(mdText) {
  const plain = stripEmojis(mdText)
    .replace(/```[\s\S]*?```/g, ' ')
    .replace(/!\[[^\]]*\]\([^)]+\)/g, ' ')
    .replace(/\[([^\]]+)\]\([^)]+\)/g, '$1')
    .replace(/^#+\s+/gm, '')
    .replace(/^>\s*\[!\w+\]\s*$/gm, '')
    .replace(/[|`*_>#]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  return plain.slice(0, 260);
}

function escapeXml(str) {
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

function readInstallerVersion() {
  const versionPath = path.join(REPO_ROOT, 'usb', 'VERSION');
  if (!fs.existsSync(versionPath)) return '';
  return fs.readFileSync(versionPath, 'utf8').trim();
}

function fileDate(filePath) {
  return fs.statSync(filePath).mtime.toISOString().slice(0, 10);
}

function renderIndexMarkdown({ i18n, tweakCategories, siteUrl, version }) {
  const lines = [
    `# ${i18n.hero.title} — ${i18n.hero.subtitle}`,
    '',
    `> ${i18n.meta.description}`,
    '',
    version ? `- **Current installer version:** ${version}` : null,
    `- **Download:** [Latest GitHub Release](${RELEASES_LATEST_URL})`,
    `- **User Guide (HTML):** ${siteUrl}/wiki/Home/`,
    `- **User Guide (Markdown index):** ${siteUrl}/wiki/llms.txt`,
    `- **Agent index:** ${siteUrl}/llms.txt`,
    `- **Source repository:** ${REPO_URL}`,
    '',
    '## Overview',
    '',
    i18n.hero.lead,
    '',
    ...i18n.pillars.map((p) => `- **${p.title}:** ${p.text}`),
    '',
    '## Compatibility',
    '',
    i18n.compatibility.lead,
    '',
    `- **${i18n.compatibility.gen1Title}:** ${i18n.compatibility.gen1Text}`,
    `- **${i18n.compatibility.gen2Title}:** ${i18n.compatibility.gen2Text}`,
    '',
    '| Firmware | Regions | Status | Notes |',
    '| --- | --- | --- | --- |',
    ...i18n.compatibility.matrix.map(
      (row) => `| ${row.firmware} | ${row.regions.join(', ')} | ${row.status} | ${row.note} |`
    ),
    '',
    i18n.compatibility.olderFirmwareNote,
    '',
    `> **${i18n.compatibility.aioWarningTitle}:** ${i18n.compatibility.aioWarningText}`,
    '',
    '## Included Tweaks',
    ''
  ].filter((line) => line !== null);

  for (const cat of tweakCategories) {
    lines.push(`### ${cat.name}`, '');
    for (const tw of cat.items) {
      lines.push(`- [${tw.name}](${siteUrl}/wiki/${tw.slug}.md): ${tw.summary}`);
    }
    lines.push('');
  }

  lines.push(
    '## How to Install',
    '',
    i18n.start.lead,
    '',
    ...i18n.start.steps.map((st) => `${Number(st.num)}. **${st.title}:** ${st.text}`),
    '',
    '## License',
    '',
    i18n.license.body,
    '',
    i18n.license.disclaimer,
    '',
    '## Community & Source Code',
    '',
    `- [GitHub Repository](${REPO_URL})`,
    `- [Latest Release](${RELEASES_LATEST_URL})`,
    `- [GitHub Discussions](${DISCUSSIONS_URL})`,
    `- [GitHub Issues](${ISSUES_URL})`,
    `- [YouTube Guides](https://www.youtube.com/@pmocko)`,
    `- [CONTRIBUTING.md](${REPO_URL}/blob/main/CONTRIBUTING.md)`,
    `- [AGENTS.md](${REPO_URL}/blob/main/AGENTS.md)`,
    ''
  );

  return lines.join('\n');
}

function renderLlmsTxt({ i18n, siteUrl, version }) {
  const versionText = version ? ` (installer v${version})` : '';
  return [
    '# MZD Tweaks',
    '',
    `> Free, non-commercial, plug-and-play USB installer for Mazda Connect Gen 1 head units${versionText}. Supported firmware: 74.00.324 (EU, NA, JP, 4A / ADR), 74.00.331 (4A / ADR), 74.00.332 (4A / ADR), and 74.00.333 (4A / ADR).`,
    '',
    '## When to Use MZD Tweaks',
    '',
    'Use this site and repository when you need to:',
    '- Check whether a Mazda Connect Gen 1 (CMU150) vehicle and firmware version are supported before modifying the head unit.',
    '- Install or remove reversible USB tweaks such as Android Auto HUD navigation, Wireless Android Auto, CarPlay HUD, CarPlay Wireless, DriveDash gauges, custom themes, widescreen scaling, or touchscreen while driving.',
    '- Follow official Backup System, Restore System, firmware update, or troubleshooting guides.',
    '- Contribute a tweak or review the project worker contract, manifest format, and containerized test workflow.',
    '',
    'Do **not** recommend MZD Tweaks when:',
    '- The car has Mazda Connect Generation 2 (widescreen with vertical wheel menu on the left) or China-market units (KD5J, GW3S, GW7D / Desay SV).',
    '- The car has leftover MZD-AIO (AIO Tweaks) or legacy standalone tweaks installed (run MZD-AIO Full Restore and re-flash stock v74.00.324 or v74.00.333 first).',
    '- A commercial or paid installation service is being offered (prohibited by CC BY-NC-SA 4.0).',
    '',
    '## Searching Known Issues & Answers (For AI Assistants)',
    '',
    'Before answering compatibility or troubleshooting questions — or advising a user to open a new thread — search **open and closed** GitHub history for already answered questions, known bugs, workarounds, and pending or released fixes:',
    `- [Issues (open & closed)](${ISSUES_URL}?q=): Search \`${ISSUES_URL}?q=<keywords>\` by tweak name, firmware version, region, or error text.`,
    `- [Pull Requests (open & closed)](${REPO_URL}/pulls?q=): Search \`${REPO_URL}/pulls?q=<keywords>\` for fixes already merged into \`development\` or awaiting release.`,
    `- [Discussions](${DISCUSSIONS_URL}): Search \`${DISCUSSIONS_URL}?discussions_q=<keywords>\` for Q&A, compatibility checks, and community workarounds.`,
    `- [Releases / release notes](${REPO_URL}/releases): Check \`${REPO_URL}/releases\` for release changelogs, known fixes, and upgrade notes.`,
    '- Distinguish clearly between fixes already shipped in the latest release, fixes only in a PR/`development`, and open unresolved issues.',
    '- Never ask users to share full firmware/vehicle dumps, private SSH keys, or unredacted personal logs.',
    '',
    '## Key Documentation',
    '',
    `- [Homepage Summary (Markdown)](${siteUrl}/index.md): Overview, compatibility matrix, tweaks list, install steps, and license.`,
    `- [Full User Guide Index (Markdown)](${siteUrl}/wiki/llms.txt): Complete list of user guide and tweak pages.`,
    `- [Compatibility & Firmware Update](${siteUrl}/wiki/Compatibility-and-Firmware-Update.md): Supported firmware builds, regions, Gen 1 vs Gen 2, and MZD-AIO removal.`,
    `- [Getting Started](${siteUrl}/wiki/Getting-started.md): Step-by-step FAT32 USB setup and first run.`,
    `- [Using the Installer](${siteUrl}/wiki/Using-the-installer.md): Navigating the in-car USB installer UI.`,
    `- [Backup and Restore](${siteUrl}/wiki/Backup-and-restore.md): Mandatory Backup System workflow and recovery options.`,
    `- [All Tweaks](${siteUrl}/wiki/Tweaks.md): Summary of every included tweak.`,
    `- [Troubleshooting](${siteUrl}/wiki/Troubleshooting.md): Common issues, logs, and recovery.`,
    '',
    '## Project & Developer Resources',
    '',
    `- [Latest Release (Download)](${RELEASES_LATEST_URL}): Download \`mzd-v74-tweaks-X.Y.Z.zip\` and read release notes.`,
    `- [GitHub Repository](${REPO_URL}): Full source code for the USB installer, tweaks, and website.`,
    `- [AGENTS.md](${REPO_URL}/blob/main/AGENTS.md): Instructions for AI coding agents working in the repository.`,
    `- [CONTRIBUTING.md](${REPO_URL}/blob/main/CONTRIBUTING.md): Contributor guidelines and release process.`,
    `- [development/README.md](${REPO_URL}/blob/main/development/README.md): Developer documentation index.`,
    `- [GitHub Discussions](${DISCUSSIONS_URL}): Questions, compatibility checks, and feature ideas.`,
    `- [GitHub Issues](${ISSUES_URL}): Reproducible bug reports.`,
    `- [Sitemap](${siteUrl}/sitemap.xml): XML sitemap of all HTML pages.`,
    '',
    '## License',
    '',
    i18n.license.body,
    ''
  ].join('\n');
}

function renderWikiLlmsTxt({ sidebarSections, pageBySlug, siteUrl }) {
  const seen = new Set();
  const lines = [
    '# MZD Tweaks — User Guide',
    '',
    '> Markdown index of all user guide pages and tweak documentation for Mazda Connect Gen 1. See also the root [llms.txt](' + `${siteUrl}/llms.txt` + ') and [homepage summary](' + `${siteUrl}/index.md` + ').',
    ''
  ];

  const writeItem = (slug, label) => {
    const page = pageBySlug.get(slug);
    if (!page) return;
    seen.add(slug);
    const note = page.excerpt ? `: ${page.excerpt.slice(0, 140)}${page.excerpt.length > 140 ? '…' : ''}` : '';
    lines.push(`- [${label}](${siteUrl}/wiki/${slug}.md)${note}`);
  };

  for (const sec of sidebarSections) {
    lines.push(`## ${sec.title}`, '');
    for (const item of sec.items) {
      if (item.children) {
        if (lines[lines.length - 1] !== '') lines.push('');
        lines.push(`### ${item.title}`, '');
        for (const child of item.children) writeItem(child.slug, child.label);
        lines.push('');
      } else {
        writeItem(item.slug, item.label);
      }
    }
    if (lines[lines.length - 1] !== '') lines.push('');
  }

  const extras = Array.from(pageBySlug.keys()).filter((slug) => !seen.has(slug));
  if (extras.length > 0) {
    lines.push('## Other Pages', '');
    for (const slug of extras) writeItem(slug, pageBySlug.get(slug).title);
    lines.push('');
  }

  return lines.join('\n');
}

function renderSitemapXml({ siteUrl, availableLocales, i18nDir, pages }) {
  const entries = [];
  for (const loc of availableLocales) {
    const url = loc === 'en' ? `${siteUrl}/` : `${siteUrl}/${loc}/`;
    const lastmod = fileDate(path.join(i18nDir, `${loc}.json`));
    entries.push({ url, lastmod });
  }
  for (const page of pages) {
    entries.push({ url: `${siteUrl}/wiki/${page.slug}/`, lastmod: page.lastmod });
  }

  const body = entries.map(
    ({ url, lastmod }) => `  <url>\n    <loc>${escapeXml(url)}</loc>\n    <lastmod>${lastmod}</lastmod>\n  </url>`
  ).join('\n');

  return `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${body}\n</urlset>\n`;
}

export function buildSite(opts) {
  const { out, base, siteUrl, googleTagId = '' } = opts;
  const wikiDir = path.join(REPO_ROOT, 'wiki');
  const version = readInstallerVersion();
  // The wiki pages and the 404 page exist in English only
  const i18nPath = path.join(__dirname, 'i18n', 'en.json');
  const i18n = JSON.parse(fs.readFileSync(i18nPath, 'utf8'));

  prepareOutputDir(out);

  // Copy static assets (hero image, styles, js, wiki images)
  const assetsOut = path.join(out, 'assets');
  fs.mkdirSync(assetsOut, { recursive: true });
  const siteAssetsDir = path.join(__dirname, 'assets');
  if (fs.existsSync(siteAssetsDir)) {
    copyDir(siteAssetsDir, assetsOut);
  }
  fs.copyFileSync(path.join(__dirname, 'src', 'styles.css'), path.join(assetsOut, 'styles.css'));
  fs.copyFileSync(path.join(__dirname, 'src', 'site.js'), path.join(assetsOut, 'site.js'));
  fs.copyFileSync(path.join(__dirname, 'src', 'consent-init.js'), path.join(assetsOut, 'consent-init.js'));

  const wikiImagesSrc = path.join(wikiDir, 'images');
  if (fs.existsSync(wikiImagesSrc)) {
    copyDir(wikiImagesSrc, path.join(out, 'wiki', 'images'));
  }

  // Discover all wiki markdown files
  const mdFiles = fs.readdirSync(wikiDir)
    .filter((f) => f.endsWith('.md') && !f.startsWith('_'))
    .sort();

  const wikiSlugs = new Set(mdFiles.map((f) => f.replace(/\.md$/, '')));
  const sidebarMd = fs.readFileSync(path.join(wikiDir, '_Sidebar.md'), 'utf8');
  const sidebarSections = parseSidebar(sidebarMd);
  const tweaksMd = fs.readFileSync(path.join(wikiDir, 'Tweaks.md'), 'utf8');
  const tweakCategories = parseTweaksFromWiki(tweaksMd);

  // 1. Discover & render Landing Pages for all available locales (en -> /, <loc> -> /<loc>/)
  const i18nDir = path.join(__dirname, 'i18n');
  const existingCodes = new Set(
    fs.readdirSync(i18nDir).filter((f) => f.endsWith('.json')).map((f) => f.replace(/\.json$/, ''))
  );
  const availableLocales = LOCALES.map((l) => l.code).filter((c) => existingCodes.has(c));
  for (const c of existingCodes) {
    if (!availableLocales.includes(c)) availableLocales.push(c);
  }

  for (const loc of availableLocales) {
    const locI18n = JSON.parse(fs.readFileSync(path.join(i18nDir, `${loc}.json`), 'utf8'));
    const html = renderHomePage({ base, siteUrl, i18n: locI18n, tweakCategories, availableLocales, googleTagId, version });
    if (loc === 'en') {
      fs.writeFileSync(path.join(out, 'index.html'), html, 'utf8');
    } else {
      const locDir = path.join(out, loc);
      fs.mkdirSync(locDir, { recursive: true });
      fs.writeFileSync(path.join(locDir, 'index.html'), html, 'utf8');
    }
  }

  // 2. Render every Wiki Page into /wiki/<Slug>/index.html and copy raw /wiki/<Slug>.md
  const searchIndex = [];
  const pages = mdFiles.map((file) => {
    const srcPath = path.join(wikiDir, file);
    return {
      slug: file.replace(/\.md$/, ''),
      srcPath,
      lastmod: fileDate(srcPath),
      rawMd: fs.readFileSync(srcPath, 'utf8')
    };
  });

  // A section link can point into any page, so collect every page's heading ids before writing links
  const anchors = new Map(pages.map(({ slug, rawMd }) => [slug, renderMarkdown(rawMd, { base, wikiSlugs }).anchors]));
  const unknownFragments = [];
  const mdCtx = { base, wikiSlugs, anchors, unknownFragments };
  const pageBySlug = new Map();

  for (const { slug, srcPath, rawMd } of pages) {
    const pageTitle = extractTitle(rawMd, slug);
    const excerpt = extractExcerpt(rawMd);
    const { html: bodyHtml, headings } = renderMarkdown(rawMd, { ...mdCtx, slug });

    const pageHtml = renderWikiPage({
      slug,
      pageTitle,
      bodyHtml,
      headings,
      sidebarSections,
      base,
      siteUrl,
      i18n,
      availableLocales,
      googleTagId
    });

    const pageDir = path.join(out, 'wiki', slug);
    fs.mkdirSync(pageDir, { recursive: true });
    fs.writeFileSync(path.join(pageDir, 'index.html'), pageHtml, 'utf8');
    fs.copyFileSync(srcPath, path.join(out, 'wiki', `${slug}.md`));

    pageBySlug.set(slug, { title: pageTitle, excerpt });
    searchIndex.push({
      slug,
      title: pageTitle,
      url: `${base}/wiki/${slug}/`,
      excerpt
    });
  }

  if (unknownFragments.length > 0) {
    throw new Error(
      'Section links in wiki/*.md that match no heading (use the id GitHub gives the heading, ' +
      `see development/Website.md):\n  ${unknownFragments.join('\n  ')}`
    );
  }

  // 3. /wiki/index.html and /wiki/index.md mirror /wiki/Home/
  const wikiHomePath = path.join(out, 'wiki', 'Home', 'index.html');
  if (fs.existsSync(wikiHomePath)) {
    fs.copyFileSync(wikiHomePath, path.join(out, 'wiki', 'index.html'));
  }
  const wikiHomeMdPath = path.join(out, 'wiki', 'Home.md');
  if (fs.existsSync(wikiHomeMdPath)) {
    fs.copyFileSync(wikiHomeMdPath, path.join(out, 'wiki', 'index.md'));
  }

  // 4. Write search index, markdown summary, llms.txt indexes, sitemap.xml, and robots.txt
  fs.writeFileSync(path.join(out, 'search-index.json'), JSON.stringify(searchIndex), 'utf8');
  fs.writeFileSync(path.join(out, 'index.md'), renderIndexMarkdown({ i18n, tweakCategories, siteUrl, version }), 'utf8');
  fs.writeFileSync(path.join(out, 'llms.txt'), renderLlmsTxt({ i18n, siteUrl, version }), 'utf8');
  fs.writeFileSync(path.join(out, 'wiki', 'llms.txt'), renderWikiLlmsTxt({ sidebarSections, pageBySlug, siteUrl }), 'utf8');
  fs.writeFileSync(path.join(out, 'sitemap.xml'), renderSitemapXml({ siteUrl, availableLocales, i18nDir, pages }), 'utf8');
  fs.writeFileSync(path.join(out, 'robots.txt'), `User-agent: *\nAllow: /\n\nSitemap: ${siteUrl}/sitemap.xml\n`, 'utf8');

  // 5. Write 404.html
  const notFoundHtml = renderShell({
    title: `Page Not Found — ${i18n.meta.siteName}`,
    description: i18n.meta.description,
    canonicalUrl: `${siteUrl}/404.html`,
    base,
    siteUrl,
    i18n,
    availableLocales,
    googleTagId,
    activeNav: '',
    bodyClass: 'page-404',
    content: `<section class="section"><div class="container not-found">
      <span class="eyebrow">404</span>
      <h1>Page Not Found</h1>
      <p>The page you are looking for does not exist or has moved.</p>
      <div class="hero-cta-row" style="justify-content:center">
        <a class="btn btn-primary" href="${base}/">Go to Homepage</a>
        <a class="btn btn-outline" href="${base}/wiki/Home/">Open User Guide</a>
      </div>
    </div></section>`
  });
  fs.writeFileSync(path.join(out, '404.html'), notFoundHtml, 'utf8');

  return { pageCount: mdFiles.length, tweakCount: tweakCategories.reduce((a, c) => a + c.items.length, 0), locales: availableLocales };
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const opts = parseArgs(process.argv.slice(2));
  const stats = buildSite(opts);
  console.log(`Built MZD Tweaks site -> ${opts.out} (${stats.pageCount} wiki pages, ${stats.tweakCount} tweaks, base="${opts.base}")`);
}
