import { icon, iconForSlug, stripEmojis } from './icons.mjs';
import { escapeHtml } from './markdown.mjs';
import { getLocaleMeta } from './locales.mjs';

export const REPO_URL = 'https://github.com/piotrmocko/mzd-v74-tweaks';
export const RELEASES_LATEST_URL = `${REPO_URL}/releases/latest`;
export const DISCUSSIONS_URL = `${REPO_URL}/discussions`;
export const ISSUES_URL = `${REPO_URL}/issues`;

export function renderShell({
  title,
  description,
  canonicalUrl,
  base,
  siteUrl,
  i18n,
  availableLocales = ['en'],
  activeNav = 'home',
  bodyClass = '',
  content
}) {
  const lang = i18n.meta.lang || 'en';
  const localeMeta = getLocaleMeta(lang);
  const homePath = lang === 'en' ? `${base}/` : `${base}/${lang}/`;
  const ogImage = `${siteUrl}/wiki/images/MZD-Tweaks-intro-social-gh.jpeg`;
  const logoSrc = `${base}/assets/mzd-tweaks-logo.png`;

  // hreflang names the same page in another language. Only the landing page is translated: the wiki
  // pages and the 404 page are English only, so they must not point at the landing pages.
  const hreflangLinks = bodyClass !== 'page-home' ? '' : [
    ...availableLocales.map((code) => {
      const href = code === 'en' ? `${siteUrl}/` : `${siteUrl}/${code}/`;
      return `\n  <link rel="alternate" hreflang="${escapeHtml(code)}" href="${escapeHtml(href)}">`;
    }),
    `\n  <link rel="alternate" hreflang="x-default" href="${escapeHtml(siteUrl)}/">`
  ].join('');

  const langItems = availableLocales.map((code) => {
    const meta = getLocaleMeta(code);
    const active = code === lang ? ' is-active' : '';
    const href = code === 'en' ? `${base}/` : `${base}/${code}/`;
    return `<a class="lang-option${active}" role="option" aria-selected="${code === lang ? 'true' : 'false'}" href="${escapeHtml(href)}" data-lang-option="${escapeHtml(code)}">${escapeHtml(meta.name)}</a>`;
  }).join('');

  // Auto-detect browser language on the default root landing page (en) when the
  // user has not explicitly picked a language yet.
  const autoLangScript = (bodyClass === 'page-home' && lang === 'en' && availableLocales.length > 1)
    ? `<script>(function(){try{var sup=${JSON.stringify(availableLocales)};var base=${JSON.stringify(base)};var saved=localStorage.getItem('mzd-site-lang');var pick=function(raw){if(!raw)return null;var l=String(raw).toLowerCase().replace(/_/g,'-');if(sup.indexOf(l)!==-1)return l;if(l==='zh-hk'||l==='zh-mo'||l==='zh-hant'||l.indexOf('zh-tw')===0)return sup.indexOf('zh-tw')!==-1?'zh-tw':null;if(l.indexOf('zh')===0)return sup.indexOf('zh-cn')!==-1?'zh-cn':null;if(l.indexOf('nb')===0||l.indexOf('nn')===0)return sup.indexOf('no')!==-1?'no':null;if(l.indexOf('iw')===0)return sup.indexOf('he')!==-1?'he':null;var p=l.split('-')[0];return sup.indexOf(p)!==-1?p:null;};var target=null;if(saved){target=pick(saved);}else{var list=(navigator.languages&&navigator.languages.length)?navigator.languages:[navigator.language];for(var i=0;i<list.length;i++){var m=pick(list[i]);if(m){target=m;break;}}}if(target&&target!=='en'){location.replace(base+'/'+target+'/'+location.hash);}}catch(e){}})();</script>`
    : '';

  return `<!doctype html>
<html lang="${escapeHtml(lang)}" dir="${escapeHtml(localeMeta.dir)}">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>${escapeHtml(title)}</title>
  <meta name="description" content="${escapeHtml(description)}">
  <link rel="canonical" href="${escapeHtml(canonicalUrl)}">${hreflangLinks}
  <link rel="icon" type="image/png" href="${escapeHtml(logoSrc)}">
  <meta property="og:type" content="website">
  <meta property="og:site_name" content="${escapeHtml(i18n.meta.siteName)}">
  <meta property="og:title" content="${escapeHtml(title)}">
  <meta property="og:description" content="${escapeHtml(description)}">
  <meta property="og:url" content="${escapeHtml(canonicalUrl)}">
  <meta property="og:image" content="${escapeHtml(ogImage)}">
  <meta name="twitter:card" content="summary_large_image">
  <meta name="twitter:title" content="${escapeHtml(title)}">
  <meta name="twitter:description" content="${escapeHtml(description)}">
  <meta name="twitter:image" content="${escapeHtml(ogImage)}">
  <meta name="theme-color" content="#0a0b0e">
  ${autoLangScript}
  <link rel="stylesheet" href="${escapeHtml(base)}/assets/styles.css">
</head>
<body class="${escapeHtml(bodyClass)}" data-base="${escapeHtml(base)}" data-lang="${escapeHtml(lang)}">
  <a class="skip-link" href="#main-content">Skip to content</a>

  <header class="site-header">
    <div class="container header-inner">
      <a class="brand" href="${escapeHtml(homePath)}">
        <span class="brand-name">MZD <span>Tweaks</span></span>
      </a>

      <nav class="site-nav" aria-label="Primary">
        <a href="${escapeHtml(homePath)}#showcase" class="${activeNav === 'home' ? 'is-active' : ''}">${escapeHtml(i18n.nav.showcase)}</a>
        <a href="${escapeHtml(homePath)}#compatibility">${escapeHtml(i18n.nav.compatibility)}</a>
        <a href="${escapeHtml(homePath)}#tweaks">${escapeHtml(i18n.nav.tweaks)}</a>
        <a href="${escapeHtml(homePath)}#start">${escapeHtml(i18n.nav.start)}</a>
        <a href="${escapeHtml(base)}/wiki/Home/" class="${activeNav === 'wiki' ? 'is-active' : ''}">${escapeHtml(i18n.nav.wiki)}</a>
      </nav>

      <div class="header-actions">
        <div class="lang-menu-wrap" data-lang-select>
          <button type="button" class="lang-trigger" aria-haspopup="listbox" aria-expanded="false" aria-label="${escapeHtml(i18n.nav.langLabel || 'Language')}" data-lang-trigger>
            ${icon('globe', 'ic ic-xs')}
            <span>${escapeHtml(localeMeta.name)}</span>
            ${icon('chevron-down', 'ic ic-xs')}
          </button>
          <div class="lang-menu" role="listbox" hidden data-lang-menu>
            ${langItems}
          </div>
        </div>
        <a class="icon-link" href="${REPO_URL}" target="_blank" rel="noopener noreferrer" aria-label="GitHub Repository">
          ${icon('github', 'ic')}
        </a>
        <a class="btn btn-primary btn-sm" href="${RELEASES_LATEST_URL}" target="_blank" rel="noopener noreferrer">
          ${icon('download', 'ic')}
          <span>${escapeHtml(i18n.nav.download)}</span>
        </a>
        <button class="nav-toggle" type="button" aria-label="Toggle navigation" aria-expanded="false" data-mobile-nav-toggle>
          ${icon('menu', 'ic')}
        </button>
      </div>
    </div>

    <div class="mobile-nav" hidden data-mobile-nav>
      <a href="${escapeHtml(homePath)}#showcase">${escapeHtml(i18n.nav.showcase)}</a>
      <a href="${escapeHtml(homePath)}#compatibility">${escapeHtml(i18n.nav.compatibility)}</a>
      <a href="${escapeHtml(homePath)}#tweaks">${escapeHtml(i18n.nav.tweaks)}</a>
      <a href="${escapeHtml(homePath)}#start">${escapeHtml(i18n.nav.start)}</a>
      <a href="${escapeHtml(base)}/wiki/Home/">${escapeHtml(i18n.nav.wiki)}</a>
      <div class="lang-menu-wrap mobile-lang-wrap" data-lang-select>
        <button type="button" class="lang-trigger" aria-haspopup="listbox" aria-expanded="false" aria-label="${escapeHtml(i18n.nav.langLabel || 'Language')}" data-lang-trigger>
          ${icon('globe', 'ic ic-xs')}
          <span>${escapeHtml(localeMeta.name)}</span>
          ${icon('chevron-down', 'ic ic-xs')}
        </button>
        <div class="lang-menu" role="listbox" hidden data-lang-menu>
          ${langItems}
        </div>
      </div>
      <a href="${RELEASES_LATEST_URL}" target="_blank" rel="noopener noreferrer">${escapeHtml(i18n.nav.download)}</a>
      <a href="${REPO_URL}" target="_blank" rel="noopener noreferrer">GitHub</a>
    </div>
  </header>

  <main id="main-content">
    ${content}
  </main>

  <footer class="site-footer">
    <div class="container footer-inner">
      <div class="footer-brand">
        <div class="brand">
          <span class="brand-name">MZD <span>Tweaks</span></span>
        </div>
        <p class="footer-tagline">${escapeHtml(i18n.footer.tagline)}</p>
        <p class="footer-license">${escapeHtml(i18n.footer.nonCommercial)}</p>
      </div>
      <div class="footer-links">
        <div>
          <h4>Guide</h4>
          <a href="${escapeHtml(base)}/wiki/Home/">User Guide Home</a>
          <a href="${escapeHtml(base)}/wiki/Compatibility-and-Firmware-Update/">Compatibility &amp; Firmware</a>
          <a href="${escapeHtml(base)}/wiki/Tweaks/">All Tweaks</a>
          <a href="${escapeHtml(base)}/wiki/Getting-started/">Getting Started</a>
          <a href="${escapeHtml(base)}/wiki/Troubleshooting/">Troubleshooting</a>
        </div>
        <div>
          <h4>Project</h4>
          <a href="${RELEASES_LATEST_URL}" target="_blank" rel="noopener noreferrer">Latest Release</a>
          <a href="${DISCUSSIONS_URL}" target="_blank" rel="noopener noreferrer">Discussions</a>
          <a href="${ISSUES_URL}" target="_blank" rel="noopener noreferrer">Issues</a>
          <a href="${REPO_URL}/blob/main/LICENSE" target="_blank" rel="noopener noreferrer">CC BY-NC-SA 4.0 License</a>
          <a href="https://www.youtube.com/@pmocko" target="_blank" rel="noopener noreferrer">YouTube Guides</a>
        </div>
      </div>
    </div>
  </footer>

  <div class="lightbox" hidden data-lightbox-modal role="dialog" aria-modal="true" aria-label="Image preview">
    <button class="lightbox-close" type="button" aria-label="Close preview" data-lightbox-close>
      ${icon('x', 'ic')}
    </button>
    <img src="" alt="" data-lightbox-img>
    <p class="lightbox-caption" data-lightbox-caption></p>
  </div>

  <script src="${escapeHtml(base)}/assets/site.js" defer></script>
</body>
</html>`;
}

export function parseSidebar(sidebarMd) {
  const sections = [];
  let currentSection = null;
  let currentGroup = null;

  for (const rawLine of sidebarMd.replace(/\r\n/g, '\n').split('\n')) {
    const heading = rawLine.match(/^###\s+(.+)$/);
    if (heading) {
      currentSection = { title: stripEmojis(heading[1]), items: [] };
      sections.push(currentSection);
      currentGroup = null;
      continue;
    }

    // Nested tweak group header: - 🎨 **Interface**
    const groupMatch = rawLine.match(/^-\s+.*\*\*([^*]+)\*\*\s*$/);
    if (groupMatch && currentSection) {
      currentGroup = { title: stripEmojis(groupMatch[1]), children: [] };
      currentSection.items.push(currentGroup);
      continue;
    }

    // Nested link:   - 🎬 [Title](Slug)
    const nestedLink = rawLine.match(/^\s{2,}-\s+.*\[([^\]]+)\]\(([^)]+)\)/);
    if (nestedLink && currentGroup) {
      currentGroup.children.push({
        label: stripEmojis(nestedLink[1]),
        slug: nestedLink[2].trim()
      });
      continue;
    }

    // Top-level link: - 🏠 [Title](Slug)
    const topLink = rawLine.match(/^-\s+.*\[([^\]]+)\]\(([^)]+)\)/);
    if (topLink && currentSection) {
      currentGroup = null;
      currentSection.items.push({
        label: stripEmojis(topLink[1]),
        slug: topLink[2].trim()
      });
    }
  }
  return sections;
}

export function renderWikiPage({
  slug,
  pageTitle,
  bodyHtml,
  headings,
  sidebarSections,
  base,
  siteUrl,
  i18n,
  availableLocales = ['en']
}) {
  const renderSidebarHtml = () => sidebarSections.map((sec) => {
    const itemsHtml = sec.items.map((item) => {
      if (item.children) {
        const hasActive = item.children.some((c) => c.slug === slug);
        const childrenHtml = item.children.map((child) => {
          const active = child.slug === slug ? ' is-active' : '';
          return `<a class="wiki-nav-link wiki-nav-sub${active}" href="${escapeHtml(base)}/wiki/${escapeHtml(child.slug)}/">${icon(iconForSlug(child.slug), 'ic ic-nav')}<span>${escapeHtml(child.label)}</span></a>`;
        }).join('');
        return `<details class="wiki-nav-group" ${hasActive ? 'open' : ''}>
          <summary>${escapeHtml(item.title)}</summary>
          <div class="wiki-nav-group-items">${childrenHtml}</div>
        </details>`;
      }
      const active = item.slug === slug ? ' is-active' : '';
      return `<a class="wiki-nav-link${active}" href="${escapeHtml(base)}/wiki/${escapeHtml(item.slug)}/">${icon(iconForSlug(item.slug), 'ic ic-nav')}<span>${escapeHtml(item.label)}</span></a>`;
    }).join('');

    return `<div class="wiki-nav-section">
      <div class="wiki-nav-heading">${escapeHtml(sec.title)}</div>
      ${itemsHtml}
    </div>`;
  }).join('');

  const tocHtml = headings.length > 1
    ? `<aside class="wiki-toc" aria-label="${escapeHtml(i18n.wiki.tocTitle)}">
        <div class="wiki-toc-title">${escapeHtml(i18n.wiki.tocTitle)}</div>
        <ul>
          ${headings.map((h) => `<li class="toc-l${h.level}"><a href="#${escapeHtml(h.id)}">${escapeHtml(h.text)}</a></li>`).join('')}
        </ul>
      </aside>`
    : '';

  const content = `
  <div class="wiki-shell container">
    <div class="wiki-mobile-bar">
      <button class="btn btn-outline btn-sm" type="button" data-wiki-sidebar-toggle aria-expanded="false">
        ${icon('menu', 'ic')}
        <span>${escapeHtml(i18n.wiki.sidebarTitle)}</span>
      </button>
      <a class="wiki-back-link" href="${escapeHtml(base)}/">${escapeHtml(i18n.wiki.backToHome)}</a>
    </div>

    <aside class="wiki-sidebar" data-wiki-sidebar aria-label="${escapeHtml(i18n.wiki.sidebarTitle)}">
      <div class="wiki-search-box">
        ${icon('search', 'ic')}
        <input type="search" placeholder="${escapeHtml(i18n.wiki.searchPlaceholder)}" aria-label="${escapeHtml(i18n.wiki.searchPlaceholder)}" data-wiki-search>
      </div>
      <div class="wiki-search-results" hidden data-wiki-search-results></div>
      <nav class="wiki-nav" data-wiki-nav>
        ${renderSidebarHtml()}
      </nav>
    </aside>

    <article class="wiki-article">
      <div class="wiki-breadcrumbs">
        <a href="${escapeHtml(base)}/">Home</a>
        ${icon('chevron-right', 'ic ic-xs')}
        <a href="${escapeHtml(base)}/wiki/Home/">User Guide</a>
        ${slug !== 'Home' ? `${icon('chevron-right', 'ic ic-xs')}<span>${escapeHtml(pageTitle)}</span>` : ''}
      </div>

      <div class="md-content">
        ${bodyHtml}
      </div>

      <div class="wiki-article-footer">
        <a class="btn btn-outline btn-sm" href="${REPO_URL}/blob/main/wiki/${escapeHtml(slug)}.md" target="_blank" rel="noopener noreferrer">
          ${icon('github', 'ic')}
          <span>${escapeHtml(i18n.wiki.editOnGithub)}</span>
        </a>
        <a class="btn btn-outline btn-sm" href="${REPO_URL}/wiki/${escapeHtml(slug)}" target="_blank" rel="noopener noreferrer">
          ${icon('external-link', 'ic')}
          <span>${escapeHtml(i18n.wiki.viewGithubWiki)}</span>
        </a>
      </div>
    </article>

    ${tocHtml}
  </div>`;

  return renderShell({
    title: `${pageTitle} — ${i18n.meta.siteName} Guide`,
    description: `${pageTitle} — MZD Tweaks user guide for Mazda Connect Gen 1.`,
    canonicalUrl: `${siteUrl}/wiki/${slug}/`,
    base,
    siteUrl,
    i18n,
    availableLocales,
    activeNav: 'wiki',
    bodyClass: 'page-wiki',
    content
  });
}
