(() => {
  'use strict';

  const base = document.body.getAttribute('data-base') || '';

  // 0. Custom Language Dropdown (MZD installer scrollbar + hash preservation)
  const LANG_HINT_DISMISS_KEY = 'mzd_lang_hint_dismissed';
  const dismissLangHint = () => {
    try { window.localStorage.setItem(LANG_HINT_DISMISS_KEY, '1'); } catch (_) {}
  };
  const langWraps = document.querySelectorAll('[data-lang-select]');
  const closeAllLangMenus = () => {
    langWraps.forEach((wrap) => {
      const trigger = wrap.querySelector('[data-lang-trigger]');
      const menu = wrap.querySelector('[data-lang-menu]');
      if (trigger) trigger.setAttribute('aria-expanded', 'false');
      if (menu) menu.setAttribute('hidden', '');
    });
  };
  langWraps.forEach((wrap) => {
    const trigger = wrap.querySelector('[data-lang-trigger]');
    const menu = wrap.querySelector('[data-lang-menu]');
    if (!trigger || !menu) return;
    trigger.addEventListener('click', (e) => {
      e.stopPropagation();
      const willOpen = menu.hasAttribute('hidden');
      closeAllLangMenus();
      if (willOpen) {
        menu.removeAttribute('hidden');
        trigger.setAttribute('aria-expanded', 'true');
      }
    });
    menu.querySelectorAll('[data-lang-option]').forEach((opt) => {
      opt.addEventListener('click', (e) => {
        dismissLangHint();
        if (window.location.hash && document.body.classList.contains('page-home')) {
          e.preventDefault();
          window.location.href = `${opt.getAttribute('href')}${window.location.hash}`;
        }
      });
    });
  });
  document.addEventListener('click', (e) => {
    if (!(e.target instanceof Element) || !e.target.closest('[data-lang-select]')) {
      closeAllLangMenus();
    }
  });
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') closeAllLangMenus();
  });

  // 0b. Non-redirecting Browser Language Suggestion Pill
  const langHint = document.querySelector('[data-lang-hint]');
  if (langHint && document.body.classList.contains('page-home')) {
    let dismissed = false;
    try { dismissed = window.localStorage.getItem(LANG_HINT_DISMISS_KEY) === '1'; } catch (_) {}

    if (!dismissed) {
      const currentLang = (document.body.getAttribute('data-lang') || 'en').toLowerCase();
      const optionMap = new Map();
      document.querySelectorAll('[data-lang-menu] [data-lang-option]').forEach((opt) => {
        const code = (opt.getAttribute('data-lang-option') || '').toLowerCase();
        const href = opt.getAttribute('href') || '';
        const name = (opt.textContent || '').trim();
        if (code && href && !optionMap.has(code)) {
          optionMap.set(code, { code, href, name });
        }
      });

      const matchLocale = (raw) => {
        if (!raw) return null;
        const l = String(raw).toLowerCase().replace(/_/g, '-');
        if (optionMap.has(l)) return l;
        if (l === 'zh-hk' || l === 'zh-mo' || l === 'zh-hant' || l.startsWith('zh-tw')) {
          return optionMap.has('zh-tw') ? 'zh-tw' : null;
        }
        if (l.startsWith('zh')) return optionMap.has('zh-cn') ? 'zh-cn' : null;
        if (l.startsWith('nb') || l.startsWith('nn')) return optionMap.has('no') ? 'no' : null;
        if (l.startsWith('iw')) return optionMap.has('he') ? 'he' : null;
        const primary = l.split('-')[0];
        return optionMap.has(primary) ? primary : null;
      };

      const preferred = (navigator.languages && navigator.languages.length)
        ? navigator.languages
        : [navigator.language];
      let matched = null;
      for (let i = 0; i < preferred.length; i++) {
        const code = matchLocale(preferred[i]);
        if (code) {
          matched = code;
          break;
        }
      }

      if (matched && matched !== currentLang) {
        const target = optionMap.get(matched);
        const linkEl = langHint.querySelector('[data-lang-hint-link]');
        const textEl = langHint.querySelector('[data-lang-hint-text]');
        const dismissBtn = langHint.querySelector('[data-lang-hint-dismiss]');
        if (target && linkEl && textEl) {
          linkEl.setAttribute('href', `${target.href}${window.location.hash || ''}`);
          textEl.textContent = `Available in ${target.name}`;
          langHint.removeAttribute('hidden');
          linkEl.addEventListener('click', dismissLangHint);
          if (dismissBtn) {
            dismissBtn.addEventListener('click', () => {
              dismissLangHint();
              langHint.setAttribute('hidden', '');
            });
          }
        }
      }
    }
  }

  // 1. Mobile Header Nav Toggle
  const navToggle = document.querySelector('[data-mobile-nav-toggle]');
  const mobileNav = document.querySelector('[data-mobile-nav]');
  if (navToggle && mobileNav) {
    navToggle.addEventListener('click', () => {
      const open = mobileNav.hasAttribute('hidden');
      mobileNav.toggleAttribute('hidden', !open);
      navToggle.setAttribute('aria-expanded', String(open));
    });
    mobileNav.querySelectorAll('a').forEach((a) => {
      a.addEventListener('click', () => {
        mobileNav.setAttribute('hidden', '');
        navToggle.setAttribute('aria-expanded', 'false');
      });
    });
  }

  // 2. Interactive Feature Showcase Tabs
  const tabButtons = document.querySelectorAll('[data-showcase-tab]');
  const panels = document.querySelectorAll('[data-showcase-panel]');
  tabButtons.forEach((btn) => {
    btn.addEventListener('click', () => {
      const id = btn.getAttribute('data-showcase-tab');
      tabButtons.forEach((b) => {
        const active = b === btn;
        b.classList.toggle('is-active', active);
        b.setAttribute('aria-selected', String(active));
      });
      panels.forEach((p) => {
        p.toggleAttribute('hidden', p.getAttribute('data-showcase-panel') !== id);
      });
    });
  });

  // 3. Showcase Side-Arrow Carousel
  document.querySelectorAll('[data-carousel]').forEach((carousel) => {
    let slides = [];
    try {
      slides = JSON.parse(carousel.getAttribute('data-slides') || '[]');
    } catch (_) {
      slides = [];
    }
    if (slides.length <= 1) return;

    const imgEl = carousel.querySelector('[data-carousel-img]');
    const capEl = carousel.querySelector('[data-carousel-caption]');
    const counterEl = carousel.querySelector('[data-carousel-counter]');
    const prevBtn = carousel.querySelector('[data-carousel-prev]');
    const nextBtn = carousel.querySelector('[data-carousel-next]');
    const dots = carousel.querySelectorAll('[data-carousel-dot]');
    let index = 0;

    const render = (nextIndex) => {
      index = (nextIndex + slides.length) % slides.length;
      const slide = slides[index];
      if (imgEl) {
        imgEl.src = slide.src;
        imgEl.alt = slide.alt || '';
      }
      if (capEl) capEl.textContent = slide.caption || '';
      if (counterEl) counterEl.textContent = `${index + 1} / ${slides.length}`;
      dots.forEach((d, di) => d.classList.toggle('is-active', di === index));
    };

    if (prevBtn) prevBtn.addEventListener('click', () => render(index - 1));
    if (nextBtn) nextBtn.addEventListener('click', () => render(index + 1));
    dots.forEach((d) => {
      d.addEventListener('click', () => render(Number(d.getAttribute('data-carousel-dot') || 0)));
    });
    carousel.addEventListener('keydown', (e) => {
      if (e.key === 'ArrowLeft') render(index - 1);
      else if (e.key === 'ArrowRight') render(index + 1);
    });
  });

  // 5. Interactive Tweak Explorer (Category Tabs + Instant Search)
  const catButtons = document.querySelectorAll('[data-tweak-cat]');
  const tweakCards = document.querySelectorAll('[data-tweak-card]');
  const tweakSearch = document.querySelector('[data-tweak-search]');
  const tweakEmpty = document.querySelector('[data-tweaks-empty]');
  let activeCat = 'all';

  const filterTweaks = () => {
    const q = (tweakSearch ? tweakSearch.value : '').trim().toLowerCase();
    let visible = 0;
    tweakCards.forEach((card) => {
      const cat = card.getAttribute('data-cat') || '';
      const text = card.getAttribute('data-search') || '';
      const matchCat = activeCat === 'all' || cat === activeCat;
      const matchQuery = !q || text.includes(q);
      const show = matchCat && matchQuery;
      card.toggleAttribute('hidden', !show);
      if (show) visible++;
    });
    if (tweakEmpty) tweakEmpty.toggleAttribute('hidden', visible > 0);
  };

  catButtons.forEach((btn) => {
    btn.addEventListener('click', () => {
      activeCat = btn.getAttribute('data-tweak-cat') || 'all';
      catButtons.forEach((b) => b.classList.toggle('is-active', b === btn));
      filterTweaks();
    });
  });
  if (tweakSearch) {
    tweakSearch.addEventListener('input', filterTweaks);
  }

  // 6. Wiki Mobile Sidebar Toggle & Instant Search
  const wikiSidebarToggle = document.querySelector('[data-wiki-sidebar-toggle]');
  const wikiSidebar = document.querySelector('[data-wiki-sidebar]');
  if (wikiSidebarToggle && wikiSidebar) {
    wikiSidebarToggle.addEventListener('click', () => {
      const open = !wikiSidebar.classList.contains('is-open');
      wikiSidebar.classList.toggle('is-open', open);
      wikiSidebarToggle.setAttribute('aria-expanded', String(open));
    });
  }

  const wikiSearchInput = document.querySelector('[data-wiki-search]');
  const wikiSearchResults = document.querySelector('[data-wiki-search-results]');
  let searchData = null;

  if (wikiSearchInput && wikiSearchResults) {
    const loadIndex = async () => {
      if (searchData) return searchData;
      try {
        const res = await fetch(`${base}/search-index.json`);
        if (res.ok) searchData = await res.json();
      } catch (_) {
        searchData = [];
      }
      return searchData || [];
    };

    wikiSearchInput.addEventListener('input', async () => {
      const q = wikiSearchInput.value.trim().toLowerCase();
      if (q.length < 2) {
        wikiSearchResults.setAttribute('hidden', '');
        wikiSearchResults.innerHTML = '';
        return;
      }
      const items = await loadIndex();
      const hits = items
        .filter((it) => it.title.toLowerCase().includes(q) || it.excerpt.toLowerCase().includes(q))
        .slice(0, 8);

      if (!hits.length) {
        wikiSearchResults.innerHTML = '<div class="wiki-search-item"><span>No matching pages found.</span></div>';
      } else {
        wikiSearchResults.innerHTML = hits.map((h) => {
          const title = h.title.replace(/&/g, '&amp;').replace(/</g, '&lt;');
          const excerpt = h.excerpt.slice(0, 90).replace(/&/g, '&amp;').replace(/</g, '&lt;');
          return `<a class="wiki-search-item" href="${h.url}"><strong>${title}</strong><span>${excerpt}...</span></a>`;
        }).join('');
      }
      wikiSearchResults.removeAttribute('hidden');
    });
  }

  // 7. Image Lightbox
  const modal = document.querySelector('[data-lightbox-modal]');
  const modalImg = document.querySelector('[data-lightbox-img]');
  const modalCap = document.querySelector('[data-lightbox-caption]');
  const modalClose = document.querySelector('[data-lightbox-close]');

  const closeLightbox = () => {
    if (modal) modal.setAttribute('hidden', '');
  };

  if (modal && modalImg) {
    document.addEventListener('click', (e) => {
      const target = e.target;
      if (target instanceof HTMLImageElement && target.hasAttribute('data-lightbox')) {
        modalImg.src = target.src;
        modalImg.alt = target.alt || '';
        if (modalCap) modalCap.textContent = target.alt || '';
        modal.removeAttribute('hidden');
      }
    });
    if (modalClose) modalClose.addEventListener('click', closeLightbox);
    modal.addEventListener('click', (e) => {
      if (e.target === modal) closeLightbox();
    });
    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') closeLightbox();
    });
  }

  // 8. GDPR Consent & Opt-In Google Tag Loader
  // Renders when data-google-tag-id is set, or automatically on local preview builds without loading GTM.
  const googleTagId = (document.body.getAttribute('data-google-tag-id') || '').trim();
  const consentBanner = document.querySelector('[data-consent-banner]');
  if (consentBanner) {
    const STORAGE_KEY = 'mzd_analytics_consent';
    const statusEl = consentBanner.querySelector('[data-consent-status]');
    const acceptBtn = consentBanner.querySelector('[data-consent-accept]');
    const declineBtn = consentBanner.querySelector('[data-consent-decline]');
    const openBtns = document.querySelectorAll('[data-consent-open]');
    let tagLoaded = false;

    const readChoice = () => {
      try {
        const val = window.localStorage.getItem(STORAGE_KEY);
        return val === 'granted' || val === 'denied' ? val : null;
      } catch (_) {
        return null;
      }
    };

    const writeChoice = (val) => {
      try {
        window.localStorage.setItem(STORAGE_KEY, val);
      } catch (_) {
        // Storage blocked; keep choice for current page view only
      }
    };

    const clearAnalyticsCookies = () => {
      const names = document.cookie
        .split(';')
        .map((part) => part.split('=')[0].trim())
        .filter((name) => name === '_ga' || name === '_gid' || name.startsWith('_ga_') || name.startsWith('_gat'));
      if (!names.length) return;

      const host = window.location.hostname;
      const parts = host.split('.');
      const domains = [''];
      if (parts.length >= 2) {
        domains.push(host);
        domains.push(`.${host}`);
        for (let i = 1; i < parts.length - 1; i++) {
          domains.push(`.${parts.slice(i).join('.')}`);
        }
      }
      const expire = 'expires=Thu, 01 Jan 1970 00:00:00 GMT; path=/';
      names.forEach((name) => {
        domains.forEach((domain) => {
          const domAttr = domain ? `; domain=${domain}` : '';
          document.cookie = `${name}=; ${expire}${domAttr}`;
        });
      });
    };

    const updateStatus = (choice) => {
      if (!statusEl) return;
      if (choice === 'granted') statusEl.textContent = consentBanner.getAttribute('data-status-granted') || '';
      else if (choice === 'denied') statusEl.textContent = consentBanner.getAttribute('data-status-denied') || '';
      else statusEl.textContent = consentBanner.getAttribute('data-status-not-set') || '';
    };

    const ensureGtag = () => {
      window.dataLayer = window.dataLayer || [];
      if (typeof window.gtag !== 'function') {
        window.gtag = function gtag() {
          window.dataLayer.push(arguments);
        };
      }
    };

    const loadGoogleTag = () => {
      if (!googleTagId) return;
      ensureGtag();
      if (!tagLoaded) {
        window.gtag('consent', 'default', {
          ad_storage: 'denied',
          ad_user_data: 'denied',
          ad_personalization: 'denied',
          analytics_storage: 'granted'
        });
        window.gtag('js', new Date());
        const script = document.createElement('script');
        script.async = true;
        script.src = `https://www.googletagmanager.com/gtm.js?id=${encodeURIComponent(googleTagId)}`;
        document.head.appendChild(script);
        tagLoaded = true;
      } else {
        window.gtag('consent', 'update', {
          ad_storage: 'denied',
          ad_user_data: 'denied',
          ad_personalization: 'denied',
          analytics_storage: 'granted'
        });
      }
    };

    const revokeGoogleTag = () => {
      if (tagLoaded && typeof window.gtag === 'function') {
        window.gtag('consent', 'update', {
          ad_storage: 'denied',
          ad_user_data: 'denied',
          ad_personalization: 'denied',
          analytics_storage: 'denied'
        });
      }
      clearAnalyticsCookies();
    };

    const initialChoice = readChoice();
    updateStatus(initialChoice);
    if (initialChoice === 'granted') {
      // Dock back to the non-sticky bottom panel so the visitor can withdraw consent anytime
      consentBanner.classList.remove('is-floating');
      loadGoogleTag();
    } else if (initialChoice === 'denied') {
      consentBanner.classList.remove('is-floating');
    } else {
      consentBanner.classList.add('is-floating');
    }

    if (acceptBtn) {
      acceptBtn.addEventListener('click', () => {
        writeChoice('granted');
        updateStatus('granted');
        consentBanner.classList.remove('is-floating');
        loadGoogleTag();
      });
    }

    if (declineBtn) {
      declineBtn.addEventListener('click', () => {
        writeChoice('denied');
        updateStatus('denied');
        consentBanner.classList.remove('is-floating');
        revokeGoogleTag();
      });
    }

    openBtns.forEach((btn) => {
      btn.addEventListener('click', () => {
        updateStatus(readChoice());
        consentBanner.classList.remove('is-floating');
        consentBanner.scrollIntoView({ behavior: 'smooth', block: 'end' });
        consentBanner.focus({ preventScroll: true });
      });
    });
  }
})();
