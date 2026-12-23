#!/usr/bin/env node
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { renderMarkdown } from './src/markdown.mjs';
import { parseSidebar, renderWikiPage, renderShell } from './src/layout.mjs';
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

export function buildSite(opts) {
  const { out, base, siteUrl, googleTagId = '' } = opts;
  const wikiDir = path.join(REPO_ROOT, 'wiki');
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
    const html = renderHomePage({ base, siteUrl, i18n: locI18n, tweakCategories, availableLocales, googleTagId });
    if (loc === 'en') {
      fs.writeFileSync(path.join(out, 'index.html'), html, 'utf8');
    } else {
      const locDir = path.join(out, loc);
      fs.mkdirSync(locDir, { recursive: true });
      fs.writeFileSync(path.join(locDir, 'index.html'), html, 'utf8');
    }
  }

  // 2. Render every Wiki Page into /wiki/<Slug>/index.html
  const searchIndex = [];
  const pages = mdFiles.map((file) => ({
    slug: file.replace(/\.md$/, ''),
    rawMd: fs.readFileSync(path.join(wikiDir, file), 'utf8')
  }));

  // A section link can point into any page, so collect every page's heading ids before writing links
  const anchors = new Map(pages.map(({ slug, rawMd }) => [slug, renderMarkdown(rawMd, { base, wikiSlugs }).anchors]));
  const unknownFragments = [];
  const mdCtx = { base, wikiSlugs, anchors, unknownFragments };

  for (const { slug, rawMd } of pages) {
    const pageTitle = extractTitle(rawMd, slug);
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

    searchIndex.push({
      slug,
      title: pageTitle,
      url: `${base}/wiki/${slug}/`,
      excerpt: extractExcerpt(rawMd)
    });
  }

  if (unknownFragments.length > 0) {
    throw new Error(
      'Section links in wiki/*.md that match no heading (use the id GitHub gives the heading, ' +
      `see development/Website.md):\n  ${unknownFragments.join('\n  ')}`
    );
  }

  // 3. /wiki/index.html mirrors /wiki/Home/
  const wikiHomePath = path.join(out, 'wiki', 'Home', 'index.html');
  if (fs.existsSync(wikiHomePath)) {
    fs.copyFileSync(wikiHomePath, path.join(out, 'wiki', 'index.html'));
  }

  // 4. Write search index
  fs.writeFileSync(path.join(out, 'search-index.json'), JSON.stringify(searchIndex), 'utf8');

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
