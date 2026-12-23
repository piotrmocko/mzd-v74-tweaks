import { icon, iconForSlug, stripEmojis } from './icons.mjs';
import { escapeHtml } from './markdown.mjs';
import { getLocaleMeta } from './locales.mjs';

export const REPO_URL = 'https://github.com/piotrmocko/mzd-v74-tweaks';
export const RELEASES_LATEST_URL = `${REPO_URL}/releases/latest`;
export const DISCUSSIONS_URL = `${REPO_URL}/discussions`;
export const ISSUES_URL = `${REPO_URL}/issues`;

const GOOGLE_TAG_ID_RE = /^(?:GTM|G|AW|DC)-[A-Z0-9]+$/i;

function normalizeGoogleTagId(rawId) {
  const id = (rawId || '').trim();
  if (!id) return '';
  if (!GOOGLE_TAG_ID_RE.test(id)) {
    throw new Error(`Invalid GOOGLE_TAG_ID "${id}" (expected format like GTM-XXXXXXX or G-XXXXXXXXXX)`);
  }
  return id;
}

function isLocalPreviewUrl(rawUrl) {
  try {
    const { hostname } = new URL(rawUrl);
    return hostname === '127.0.0.1' || hostname === 'localhost' || hostname === '[::1]';
  } catch (_) {
    return false;
  }
}

const DEFAULT_CONSENT = {
  title: 'Privacy & Analytics Cookies',
  summary: 'This site uses optional Google Analytics (via Google Tag Manager) with Google Consent Mode v2. Analytics cookies and tracking remain disabled until you opt in. Advertising and remarketing remain disabled.',
  detailsToggle: 'Privacy details',
  detailsProviderLabel: 'Provider:',
  detailsProvider: 'Google Ireland Limited / Google LLC (Google Tag Manager & Google Analytics). Data may be transferred outside the EEA under Google\'s standard safeguards.',
  detailsPurposeLabel: 'Purpose:',
  detailsPurpose: 'Aggregated visitor statistics to understand which guides and tweaks are most helpful.',
  detailsStorageLabel: 'Storage:',
  detailsStorage: 'mzd_analytics_consent in browser localStorage saves your choice. Analytics cookies (_ga, _ga_*) are set only after you accept.',
  detailsBasisLabel: 'Legal basis:',
  detailsBasis: 'Your explicit consent (GDPR Art. 6(1)(a)). You can withdraw or change it anytime via Cookie settings in the footer.',
  privacyPolicyLink: 'Google Privacy Policy',
  accept: 'Accept analytics',
  decline: 'Decline',
  manageLink: 'Cookie settings',
  statusLabel: 'Current choice:',
  statusNotSet: 'Not chosen (analytics off)',
  statusGranted: 'Accepted (analytics on)',
  statusDenied: 'Declined (analytics off)'
};

function renderConsentBanner(consent) {
  return `
  <aside class="consent-banner is-floating" role="region" aria-label="${escapeHtml(consent.title)}" tabindex="-1" data-consent-banner
    data-status-not-set="${escapeHtml(consent.statusNotSet)}"
    data-status-granted="${escapeHtml(consent.statusGranted)}"
    data-status-denied="${escapeHtml(consent.statusDenied)}">
    <div class="container consent-inner">
      <div class="consent-copy">
        <h2 class="consent-title">
          ${icon('shield-check', 'ic ic-h')}
          <span>${escapeHtml(consent.title)}</span>
        </h2>
        <p class="consent-summary">${escapeHtml(consent.summary)}</p>
        <p class="consent-status" aria-live="polite">
          <span>${escapeHtml(consent.statusLabel)}</span>
          <strong data-consent-status>${escapeHtml(consent.statusNotSet)}</strong>
        </p>
        <details class="consent-details">
          <summary>${escapeHtml(consent.detailsToggle)}</summary>
          <ul>
            <li><strong>${escapeHtml(consent.detailsProviderLabel)}</strong> ${escapeHtml(consent.detailsProvider)}</li>
            <li><strong>${escapeHtml(consent.detailsPurposeLabel)}</strong> ${escapeHtml(consent.detailsPurpose)}</li>
            <li><strong>${escapeHtml(consent.detailsStorageLabel)}</strong> ${escapeHtml(consent.detailsStorage)}</li>
            <li><strong>${escapeHtml(consent.detailsBasisLabel)}</strong> ${escapeHtml(consent.detailsBasis)}</li>
          </ul>
          <a href="https://policies.google.com/privacy" target="_blank" rel="noopener noreferrer">${escapeHtml(consent.privacyPolicyLink)}</a>
        </details>
      </div>
      <div class="consent-actions">
        <button type="button" class="btn btn-consent" data-consent-decline>${escapeHtml(consent.decline)}</button>
        <button type="button" class="btn btn-consent" data-consent-accept>${escapeHtml(consent.accept)}</button>
      </div>
    </div>
  </aside>`;
}

export function renderShell({
  title,
  description,
  canonicalUrl,
  base,
  siteUrl,
  i18n,
  availableLocales = ['en'],
  googleTagId = '',
  markdownUrl = '',
  keywords = '',
  jsonLd = null,
  activeNav = 'home',
  bodyClass = '',
  content
}) {
  const lang = i18n.meta.lang || 'en';
  const localeMeta = getLocaleMeta(lang);
  const homePath = lang === 'en' ? `${base}/` : `${base}/${lang}/`;
  const ogImage = `${siteUrl}/wiki/images/MZD-Tweaks-intro-social-gh.jpeg`;
  const logoSrc = `${base}/assets/mzd-tweaks-logo.png`;
  const tagId = normalizeGoogleTagId(googleTagId);
  const showConsentBanner = Boolean(tagId) || isLocalPreviewUrl(siteUrl);
  const consent = i18n.consent || DEFAULT_CONSENT;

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

  const jsonLdScript = jsonLd
    ? `\n  <script type="application/ld+json">${JSON.stringify(jsonLd).replace(/</g, '\\u003c')}</script>`
    : '';
  const keywordsMeta = keywords
    ? `\n  <meta name="keywords" content="${escapeHtml(keywords)}">`
    : '';
  const markdownAlternateLink = markdownUrl
    ? `\n  <link rel="alternate" type="text/markdown" href="${escapeHtml(markdownUrl)}">`
    : '';
  const googleTagSrc = tagId
    ? (/^GTM-/i.test(tagId)
      ? `https://www.googletagmanager.com/gtm.js?id=${encodeURIComponent(tagId)}`
      : `https://www.googletagmanager.com/gtag/js?id=${encodeURIComponent(tagId)}`)
    : '';
  const googleTagHead = tagId
    ? `\n  <script src="${escapeHtml(base)}/assets/consent-init.js" data-google-tag-id="${escapeHtml(tagId)}"></script>\n  <script async src="${escapeHtml(googleTagSrc)}"></script>`
    : '';

  return `<!doctype html>
<html lang="${escapeHtml(lang)}" dir="${escapeHtml(localeMeta.dir)}">
<head>${googleTagHead}
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>${escapeHtml(title)}</title>
  <meta name="description" content="${escapeHtml(description)}">${keywordsMeta}
  <link rel="canonical" href="${escapeHtml(canonicalUrl)}">${hreflangLinks}${markdownAlternateLink}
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
  <link rel="stylesheet" href="${escapeHtml(base)}/assets/styles.css">${jsonLdScript}
</head>
<body class="${escapeHtml(bodyClass)}" data-base="${escapeHtml(base)}" data-lang="${escapeHtml(lang)}"${tagId ? ` data-google-tag-id="${escapeHtml(tagId)}"` : ''}>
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
${bodyClass === 'page-home' && availableLocales.length > 1 ? `
  <div class="lang-hint" hidden role="region" aria-label="Language suggestion" data-lang-hint>
    <div class="container lang-hint-inner">
      <a class="lang-hint-link" href="${escapeHtml(homePath)}" data-lang-hint-link>
        ${icon('globe', 'ic ic-xs')}
        <span data-lang-hint-text></span>
        ${icon('arrow-right', 'ic ic-xs')}
      </a>
      <button type="button" class="lang-hint-close" aria-label="Dismiss" data-lang-hint-dismiss>
        ${icon('x', 'ic ic-xs')}
      </button>
    </div>
  </div>` : ''}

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
          <p class="footer-heading">Guide</p>
          <a href="${escapeHtml(base)}/wiki/Home/">User Guide Home</a>
          <a href="${escapeHtml(base)}/wiki/Compatibility-and-Firmware-Update/">Compatibility &amp; Firmware</a>
          <a href="${escapeHtml(base)}/wiki/Tweaks/">All Tweaks</a>
          <a href="${escapeHtml(base)}/wiki/Getting-started/">Getting Started</a>
          <a href="${escapeHtml(base)}/wiki/Troubleshooting/">Troubleshooting</a>
        </div>
        <div>
          <p class="footer-heading">Project</p>
          <a href="${RELEASES_LATEST_URL}" target="_blank" rel="noopener noreferrer">Latest Release</a>
          <a href="${DISCUSSIONS_URL}" target="_blank" rel="noopener noreferrer">Discussions</a>
          <a href="${ISSUES_URL}" target="_blank" rel="noopener noreferrer">Issues</a>
          <a href="${REPO_URL}/blob/main/LICENSE" target="_blank" rel="noopener noreferrer">CC BY-NC-SA 4.0 License</a>
          <a href="https://www.youtube.com/@pmocko" target="_blank" rel="noopener noreferrer">YouTube Guides</a>
          ${showConsentBanner ? `<button type="button" class="footer-link-btn" data-consent-open>${escapeHtml(consent.manageLink)}</button>` : ''}
        </div>
      </div>
    </div>
  </footer>
${showConsentBanner ? renderConsentBanner(consent) : ''}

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
  availableLocales = ['en'],
  googleTagId = ''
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
    googleTagId,
    markdownUrl: `${siteUrl}/wiki/${slug}.md`,
    activeNav: 'wiki',
    bodyClass: 'page-wiki',
    content
  });
}
