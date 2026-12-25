import { icon, iconForSlug, stripEmojis } from './icons.mjs';
import { escapeHtml } from './markdown.mjs';
import { renderShell, REPO_URL, RELEASES_LATEST_URL } from './layout.mjs';

const CORE_CONTRIBUTORS = [
  'piotrmocko',
  'softwarecrash',
  'patrikguth',
  'PingusPepan',
  'ScorpAL'
];

const UPSTREAM_CONTRIBUTORS = [
  { handle: 'VitaliyKurokhtin', project: 'OEM Android Auto Mods', url: 'https://github.com/VitaliyKurokhtin/oem-aa-mod' },
  { handle: 'PingusPepan & patrikguth', project: 'OEM AA Wireless Mod', url: 'https://github.com/PingusPepan/oem-aa-mod' },
  { handle: 'PingusPepan', project: 'cmu150-rtl8811au (TP-Link Archer T2U Driver)', url: 'https://github.com/PingusPepan/cmu150-rtl8811au' },
  { handle: 'KidMixer', project: 'CarPlay HUD Mod', url: 'https://github.com/KidMixer/mazda-carplay-hud' },
  { handle: 'Bijan-A', project: 'OEM AA Mod Installer basis', url: 'https://github.com/Bijan-A/oem-aa-mod-installer' },
  { handle: 'ScorpAL', project: 'MZD UI Emulator', url: 'https://github.com/ScorpAL/mzd-emu' },
  { handle: 'Kenatia', project: 'CarPlay Wireless', url: 'https://github.com/Kenatia/mazda-cmu150-wcp-mod' },
  { handle: 'luxubuok', project: 'CarPlay Wireless Enable', url: 'https://github.com/luxubuok/mazda-carplay-wireless-enable' },
  { handle: 'Trevelopment/MZD-AIO', project: 'AIO Tweaks (concepts and basis)', url: 'https://github.com/Trevelopment/MZD-AIO' }
];

export function parseTweaksFromWiki(tweaksMd) {
  const categories = [];
  let current = null;

  for (const line of tweaksMd.replace(/\r\n/g, '\n').split('\n')) {
    const h2 = line.match(/^##\s+(.+)$/);
    if (h2) {
      const name = stripEmojis(h2[1]);
      if (['Interface', 'System', 'Tools', 'Traffic Jam'].includes(name)) {
        current = { id: name.toLowerCase().replace(/\s+/g, '-'), name, items: [] };
        categories.push(current);
      } else {
        current = null;
      }
      continue;
    }

    if (current && line.startsWith('|')) {
      const m = line.match(/^\|\s*[^|]*\[([^\]]+)\]\(([^)]+)\)\s*\|\s*(.+?)\s*\|$/);
      if (m) {
        current.items.push({
          name: stripEmojis(m[1]),
          slug: m[2].trim(),
          summary: stripEmojis(m[3]).replace(/`([^`]+)`/g, '$1').replace(/\*\*([^*]+)\*\*/g, '$1'),
          category: current.id,
          categoryName: current.name,
          iconName: iconForSlug(m[2].trim())
        });
      }
    }
  }
  return categories;
}

function renderShowcasePanel(tab, index, base, i18n) {
  const hiddenAttr = index === 0 ? '' : ' hidden';
  const highlights = tab.highlights
    .map((h) => `<li>${icon('check-circle', 'ic ic-accent')}<span>${escapeHtml(h)}</span></li>`)
    .join('');

  const imgs = tab.images || [];
  const primary = imgs[0];
  const hasMultiple = imgs.length > 1;
  const slidesJson = escapeHtml(JSON.stringify(imgs.map((img) => ({
    src: `${base}/${img.src}`,
    alt: img.alt,
    caption: img.caption || ''
  }))));

  const arrowsHtml = hasMultiple
    ? `<button type="button" class="carousel-arrow carousel-prev" aria-label="${escapeHtml(i18n.showcase.prevLabel)}" data-carousel-prev>${icon('chevron-left', 'ic')}</button>
       <button type="button" class="carousel-arrow carousel-next" aria-label="${escapeHtml(i18n.showcase.nextLabel)}" data-carousel-next>${icon('chevron-right', 'ic')}</button>`
    : '';

  const dotsHtml = hasMultiple
    ? `<div class="carousel-controls">
        <span class="carousel-counter" data-carousel-counter>1 / ${imgs.length}</span>
        <div class="carousel-dots" role="tablist" aria-label="Preview slides">
          ${imgs.map((_, ii) => `<button type="button" class="carousel-dot${ii === 0 ? ' is-active' : ''}" aria-label="Slide ${ii + 1}" data-carousel-dot="${ii}"></button>`).join('')}
        </div>
      </div>`
    : '';

  const mediaHtml = `
    <div class="mzd-bezel" data-carousel data-slides="${slidesJson}" tabindex="0">
      <div class="bezel-screen">
        <img src="${escapeHtml(base)}/${escapeHtml(primary.src)}" alt="${escapeHtml(primary.alt)}" loading="lazy" data-carousel-img data-lightbox="true">
        ${arrowsHtml}
      </div>
      <div class="bezel-foot">
        <span class="bezel-hint" data-carousel-caption>${escapeHtml(primary.caption || '')}</span>
        ${dotsHtml}
      </div>
    </div>`;

  return `
  <div class="showcase-panel" id="panel-${escapeHtml(tab.id)}" role="tabpanel"${hiddenAttr} data-showcase-panel="${escapeHtml(tab.id)}">
    <div class="showcase-media">
      ${mediaHtml}
    </div>
    <div class="showcase-copy">
      <h3>${escapeHtml(tab.title)}</h3>
      <p>${escapeHtml(tab.description)}</p>
      <ul class="feature-checks">${highlights}</ul>
      <a class="btn btn-outline" href="${escapeHtml(base)}/wiki/${escapeHtml(tab.linkSlug)}/">
        <span>${escapeHtml(tab.linkText)}</span>
        ${icon('arrow-right', 'ic')}
      </a>
    </div>
  </div>`;
}

const HOME_KEYWORDS = 'Mazda Connect Gen 1, MZD Tweaks, USB installer, Android Auto, Apple CarPlay, HUD navigation, DriveDash, custom themes, touchscreen while driving, v74.00.324';

export function renderHomePage({ base, siteUrl, i18n, tweakCategories, availableLocales = ['en'], googleTagId = '', version = '' }) {
  const allTweaks = tweakCategories.flatMap((c) => c.items);

  const pillarsHtml = i18n.pillars.map((p) => `
    <div class="pillar-card">
      <div class="pillar-ic">${icon(p.icon, 'ic')}</div>
      <h2>${escapeHtml(p.title)}</h2>
      <p>${escapeHtml(p.text)}</p>
    </div>`).join('');

  const showcaseTabsHtml = i18n.showcase.tabs.map((tab, idx) => `
    <button type="button" class="showcase-tab${idx === 0 ? ' is-active' : ''}" role="tab" aria-selected="${idx === 0 ? 'true' : 'false'}" aria-controls="panel-${escapeHtml(tab.id)}" data-showcase-tab="${escapeHtml(tab.id)}">
      ${icon(tab.icon, 'ic')}
      <span>${escapeHtml(tab.label)}</span>
    </button>`).join('');

  const showcasePanelsHtml = i18n.showcase.tabs
    .map((tab, idx) => renderShowcasePanel(tab, idx, base, i18n))
    .join('');

  const matrixRowsHtml = i18n.compatibility.matrix.map((row, idx) => {
    const badges = row.regions.map((r) => `<span class="region-pill">${escapeHtml(r)}</span>`).join('');
    const isOk = idx < 3;
    const statusCls = isOk ? 'status-ok' : 'status-unknown';
    return `
      <tr>
        <td><code>${escapeHtml(row.firmware)}</code></td>
        <td><div class="region-pills">${badges}</div></td>
        <td><span class="status-pill ${statusCls}">${escapeHtml(row.status)}</span></td>
        <td class="muted">${escapeHtml(row.note)}</td>
      </tr>`;
  }).join('');

  const catNames = i18n.tweaks.categoryNames || {};
  const readMoreLabel = i18n.tweaks.readMore || 'Read guide';
  const catTabsHtml = [
    `<button type="button" class="filter-tab is-active" data-tweak-cat="all">${escapeHtml(i18n.tweaks.allTab)} <span class="tab-count">${allTweaks.length}</span></button>`,
    ...tweakCategories.map((c) => `<button type="button" class="filter-tab" data-tweak-cat="${escapeHtml(c.id)}">${escapeHtml(catNames[c.id] || c.name)} <span class="tab-count">${c.items.length}</span></button>`)
  ].join('');

  const tweakCardsHtml = allTweaks.map((tw) => {
    const localizedCat = catNames[tw.category] || tw.categoryName;
    return `
    <a class="tweak-card" href="${escapeHtml(base)}/wiki/${escapeHtml(tw.slug)}/" data-tweak-card data-cat="${escapeHtml(tw.category)}" data-search="${escapeHtml(`${tw.name} ${tw.summary} ${tw.categoryName} ${localizedCat}`.toLowerCase())}">
      <div class="tweak-card-top">
        <span class="tweak-ic">${icon(tw.iconName, 'ic')}</span>
        <span class="tweak-cat">${escapeHtml(localizedCat)}</span>
      </div>
      <h3>${escapeHtml(tw.name)}</h3>
      <p>${escapeHtml(tw.summary)}</p>
      <span class="tweak-more">${escapeHtml(readMoreLabel)} ${icon('arrow-right', 'ic ic-xs')}</span>
    </a>`;
  }).join('');

  const stepsHtml = i18n.start.steps.map((st) => `
    <div class="step-card">
      <div class="step-num">${escapeHtml(st.num)}</div>
      <h3>${escapeHtml(st.title)}</h3>
      <p>${escapeHtml(st.text)}</p>
    </div>`).join('');

  const communityCardsHtml = i18n.community.cards.map((c) => `
    <a class="community-card" href="${escapeHtml(c.href)}" target="_blank" rel="noopener noreferrer">
      <div class="pillar-ic">${icon(c.icon, 'ic')}</div>
      <h3>${escapeHtml(c.title)}</h3>
      <p>${escapeHtml(c.text)}</p>
      <span class="tweak-more">${escapeHtml(c.linkText)} ${icon('external-link', 'ic ic-xs')}</span>
    </a>`).join('');

  const coreContribHtml = CORE_CONTRIBUTORS.map((u) => `
    <a class="contrib-pill" href="https://github.com/${escapeHtml(u)}" target="_blank" rel="noopener noreferrer">@${escapeHtml(u)}</a>`
  ).join('');

  const upstreamContribHtml = UPSTREAM_CONTRIBUTORS.map((u) => `
    <li>
      <a href="${escapeHtml(u.url)}" target="_blank" rel="noopener noreferrer">${escapeHtml(u.project)}</a>
      <span class="muted">by ${escapeHtml(u.handle)}</span>
    </li>`).join('');

  const content = `
  <section class="hero">
    <div class="hero-bg" aria-hidden="true">
      <img src="${escapeHtml(base)}/assets/hero-bg.jpg" alt="" fetchpriority="high">
      <div class="hero-scrim"></div>
    </div>

    <div class="container hero-inner">
      <div class="hero-content">
        <div class="hero-eyebrow">${icon('usb', 'ic ic-xs')}<span>${escapeHtml(i18n.hero.eyebrow)}</span></div>
        <h1 class="hero-title">${escapeHtml(i18n.hero.title)}</h1>
        <p class="hero-subtitle">${escapeHtml(i18n.hero.subtitle)}</p>
        <div class="hero-glow-line" aria-hidden="true"></div>
        <p class="hero-lead">${escapeHtml(i18n.hero.lead)}</p>

        <div class="hero-fw-block" aria-label="${escapeHtml(i18n.hero.firmwareLabel)}">
          <div class="fw-chip">
            <span class="fw-ver">v74.00.324</span>
            <span class="fw-reg">EU · NA · JP · 4A / ADR</span>
          </div>
          <div class="fw-chip">
            <span class="fw-ver">v74.00.331</span>
            <span class="fw-reg">4A / ADR</span>
          </div>
          <div class="fw-chip">
            <span class="fw-ver">v74.00.333</span>
            <span class="fw-reg">4A / ADR</span>
          </div>
        </div>

        <div class="hero-cta-row">
          <a class="btn btn-primary btn-lg" href="${RELEASES_LATEST_URL}" target="_blank" rel="noopener noreferrer">
            ${icon('download', 'ic')}
            <span>${escapeHtml(i18n.hero.ctaPrimary)}</span>
          </a>
          <a class="btn btn-outline btn-lg" href="#showcase">
            <span>${escapeHtml(i18n.hero.ctaSecondary)}</span>
            ${icon('arrow-right', 'ic')}
          </a>
          <a class="btn btn-ghost btn-lg" href="${escapeHtml(base)}/wiki/Home/">
            ${icon('book', 'ic')}
            <span>${escapeHtml(i18n.hero.ctaWiki)}</span>
          </a>
        </div>
        <p class="hero-release-note">${escapeHtml(i18n.hero.releaseNote)}</p>
      </div>
    </div>
  </section>

  <section class="pillars-section">
    <div class="container">
      <div class="pillars-grid">
        ${pillarsHtml}
      </div>
    </div>
  </section>

  <section class="section" id="showcase">
    <div class="container">
      <div class="section-head">
        <span class="eyebrow">${escapeHtml(i18n.showcase.eyebrow)}</span>
        <h2>${escapeHtml(i18n.showcase.title)}</h2>
        <p>${escapeHtml(i18n.showcase.lead)}</p>
      </div>

      <div class="showcase-tabs" role="tablist" aria-label="Feature showcase">
        ${showcaseTabsHtml}
      </div>

      <div class="showcase-stage">
        ${showcasePanelsHtml}
      </div>
    </div>
  </section>

  <section class="section section-alt" id="compatibility">
    <div class="container">
      <div class="section-head">
        <span class="eyebrow">${escapeHtml(i18n.compatibility.eyebrow)}</span>
        <h2>${escapeHtml(i18n.compatibility.title)}</h2>
        <p>${escapeHtml(i18n.compatibility.lead)}</p>
      </div>

      <div class="gen-compare">
        <div class="gen-card">
          <div class="gen-display-stage gen-display-stage-gen1">
            <div class="gen-screen-frame gen-screen-gen1">
              <img src="${escapeHtml(base)}/wiki/images/mzd-tweaks/mzd-home-stock-red-glow.png" alt="MZD Connect Generation 1 home screen with circular icons and red glow" loading="lazy" data-lightbox="true">
              <span class="gen-stamp gen-stamp-ok" aria-label="Supported">${icon('check-circle', 'ic')}</span>
            </div>
          </div>
          <div class="gen-card-body">
            <div class="gen-badge gen-badge-ok">${icon('check-circle', 'ic ic-xs')}<span>${escapeHtml(i18n.compatibility.gen1Title)}</span></div>
            <p>${escapeHtml(i18n.compatibility.gen1Text)}</p>
          </div>
        </div>

        <div class="gen-card">
          <div class="gen-display-stage gen-display-stage-gen2">
            <div class="gen-screen-frame gen-screen-gen2">
              <img src="${escapeHtml(base)}/wiki/images/mzd-connect/mazda-connect-gen-2.jpg" alt="Mazda Connect Generation 2 home screen — not supported" loading="lazy" data-lightbox="true">
              <span class="gen-stamp gen-stamp-no" aria-label="Not supported">${icon('x-circle', 'ic')}</span>
            </div>
          </div>
          <div class="gen-card-body">
            <div class="gen-badge gen-badge-no">${icon('x-circle', 'ic ic-xs')}<span>${escapeHtml(i18n.compatibility.gen2Title)}</span></div>
            <p>${escapeHtml(i18n.compatibility.gen2Text)}</p>
          </div>
        </div>
      </div>

      <div class="aio-warning-banner" role="alert">
        <div class="aio-warning-ic">${icon('alert-triangle', 'ic')}</div>
        <div class="aio-warning-body">
          <h3>${escapeHtml(i18n.compatibility.aioWarningTitle)}</h3>
          <p>${escapeHtml(i18n.compatibility.aioWarningText)}</p>
          <a class="aio-warning-link" href="${escapeHtml(base)}/wiki/Compatibility-and-Firmware-Update/#mzd-aio-aio-tweaks-other-tweak-projects-compatibility">
            <span>${escapeHtml(i18n.compatibility.aioWarningLink)}</span>
            ${icon('arrow-right', 'ic ic-xs')}
          </a>
        </div>
      </div>

      <div class="compat-matrix-card">
        <h3>${escapeHtml(i18n.compatibility.matrixTitle)}</h3>
        <div class="table-wrap">
          <table>
            <thead>
              <tr>
                <th>Firmware</th>
                <th>Regions</th>
                <th>Status</th>
                <th>Notes</th>
              </tr>
            </thead>
            <tbody>
              ${matrixRowsHtml}
            </tbody>
          </table>
        </div>
        <div class="compat-matrix-foot">
          <p>${escapeHtml(i18n.compatibility.olderFirmwareNote)}</p>
          <a class="btn btn-outline btn-sm" href="${escapeHtml(base)}/wiki/Compatibility-and-Firmware-Update/">
            <span>${escapeHtml(i18n.compatibility.guideLink)}</span>
            ${icon('arrow-right', 'ic ic-xs')}
          </a>
        </div>
      </div>
    </div>
  </section>

  <section class="section" id="tweaks">
    <div class="container">
      <div class="section-head">
        <span class="eyebrow">${escapeHtml(i18n.tweaks.eyebrow)}</span>
        <h2>${escapeHtml(i18n.tweaks.title)}</h2>
        <p>${escapeHtml(i18n.tweaks.lead)}</p>
      </div>

      <div class="tweaks-toolbar">
        <div class="filter-tabs" role="tablist" aria-label="Tweak categories">
          ${catTabsHtml}
        </div>
        <div class="tweak-search">
          ${icon('search', 'ic')}
          <input type="search" placeholder="${escapeHtml(i18n.tweaks.searchPlaceholder)}" aria-label="${escapeHtml(i18n.tweaks.searchPlaceholder)}" data-tweak-search>
        </div>
      </div>

      <div class="tweaks-grid" data-tweaks-grid>
        ${tweakCardsHtml}
      </div>
      <p class="tweaks-empty" hidden data-tweaks-empty>${escapeHtml(i18n.tweaks.emptyMessage)}</p>
    </div>
  </section>

  <section class="section section-alt" id="start">
    <div class="container">
      <div class="section-head">
        <span class="eyebrow">${escapeHtml(i18n.start.eyebrow)}</span>
        <h2>${escapeHtml(i18n.start.title)}</h2>
        <p>${escapeHtml(i18n.start.lead)}</p>
      </div>

      <div class="steps-grid">
        ${stepsHtml}
      </div>

      <div class="start-cta-bar">
        <a class="btn btn-primary btn-lg" href="${RELEASES_LATEST_URL}" target="_blank" rel="noopener noreferrer">
          ${icon('download', 'ic')}
          <span>${escapeHtml(i18n.start.ctaPrimary)}</span>
        </a>
        <div class="start-sublinks">
          ${i18n.start.links.map((l) => `<a href="${escapeHtml(base)}/wiki/${escapeHtml(l.slug)}/">${escapeHtml(l.label)}</a>`).join('<span class="dot">·</span>')}
        </div>
      </div>
    </div>
  </section>

  <section class="section" id="license">
    <div class="container">
      <div class="license-card">
        <div class="license-ic">${icon('shield-check', 'ic')}</div>
        <div class="license-body">
          <span class="eyebrow">${escapeHtml(i18n.license.eyebrow)}</span>
          <h2>${escapeHtml(i18n.license.title)}</h2>
          <p>${escapeHtml(i18n.license.body)}</p>
          <p class="license-disclaimer">${escapeHtml(i18n.license.disclaimer)}</p>
          <a class="btn btn-outline btn-sm" href="${REPO_URL}/blob/main/LICENSE" target="_blank" rel="noopener noreferrer">
            <span>${escapeHtml(i18n.license.licenseLink)}</span>
            ${icon('external-link', 'ic ic-xs')}
          </a>
        </div>
      </div>
    </div>
  </section>

  <section class="section section-alt" id="community">
    <div class="container">
      <div class="section-head">
        <span class="eyebrow">${escapeHtml(i18n.community.eyebrow)}</span>
        <h2>${escapeHtml(i18n.community.title)}</h2>
      </div>
      <div class="community-grid">
        ${communityCardsHtml}
      </div>
      <p class="community-foot">
        ${escapeHtml(i18n.community.wikiGuideLabel)}
        <a href="${escapeHtml(base)}/wiki/Reporting-Issues-and-Discussions/">${escapeHtml(i18n.community.wikiGuideLink)}</a>
        · <a href="${escapeHtml(base)}/wiki/Mazda-Mods-and-Guides/">Mazda Mods &amp; Guides</a>
      </p>
    </div>
  </section>

  <section class="section" id="contributors">
    <div class="container">
      <div class="section-head">
        <span class="eyebrow">${escapeHtml(i18n.contributors.eyebrow)}</span>
        <h2>${escapeHtml(i18n.contributors.title)}</h2>
      </div>

      <div class="contrib-layout">
        <div class="contrib-box">
          <h3>${escapeHtml(i18n.contributors.coreTitle)}</h3>
          <div class="contrib-pills">${coreContribHtml}</div>

          <h3 class="mt-lg">${escapeHtml(i18n.contributors.devTitle)}</h3>
          <p class="muted">${escapeHtml(i18n.contributors.devText)}</p>
          <div class="dev-links">
            <a href="${REPO_URL}/blob/main/CONTRIBUTING.md" target="_blank" rel="noopener noreferrer">CONTRIBUTING.md</a>
            <a href="${REPO_URL}/blob/main/development/README.md" target="_blank" rel="noopener noreferrer">development/README.md</a>
            <a href="${REPO_URL}/blob/main/AGENTS.md" target="_blank" rel="noopener noreferrer">AGENTS.md</a>
          </div>
        </div>

        <div class="contrib-box">
          <h3>${escapeHtml(i18n.contributors.upstreamTitle)}</h3>
          <ul class="upstream-list">${upstreamContribHtml}</ul>
        </div>
      </div>
    </div>
  </section>`;

  const lang = i18n.meta.lang || 'en';
  const canonicalUrl = lang === 'en' ? `${siteUrl}/` : `${siteUrl}/${lang}/`;
  const isDefaultLocale = lang === 'en';
  const jsonLd = !isDefaultLocale ? null : {
    '@context': 'https://schema.org',
    '@type': 'SoftwareApplication',
    name: 'MZD Tweaks',
    alternateName: 'mzd-v74-tweaks',
    description: i18n.meta.description,
    url: `${siteUrl}/`,
    applicationCategory: 'UtilitiesApplication',
    operatingSystem: 'Mazda Connect Gen 1 (CMU150, v74.00.324, v74.00.331, v74.00.333)',
    ...(version ? { softwareVersion: version } : {}),
    license: 'https://creativecommons.org/licenses/by-nc-sa/4.0/',
    isAccessibleForFree: true,
    offers: {
      '@type': 'Offer',
      price: '0',
      priceCurrency: 'USD'
    },
    keywords: HOME_KEYWORDS,
    downloadUrl: RELEASES_LATEST_URL,
    codeRepository: REPO_URL,
    sameAs: [
      REPO_URL,
      'https://www.youtube.com/@pmocko'
    ]
  };

  return renderShell({
    title: i18n.meta.title,
    description: i18n.meta.description,
    canonicalUrl,
    base,
    siteUrl,
    i18n,
    availableLocales,
    googleTagId,
    markdownUrl: isDefaultLocale ? `${siteUrl}/index.md` : '',
    keywords: isDefaultLocale ? HOME_KEYWORDS : '',
    jsonLd,
    activeNav: 'home',
    bodyClass: 'page-home',
    content
  });
}
