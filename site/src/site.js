(() => {
  'use strict';

  const base = document.body.getAttribute('data-base') || '';

  // 0. Custom Language Dropdown (MZD installer scrollbar + preference + hash)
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
        const targetLang = opt.getAttribute('data-lang-option');
        if (targetLang) {
          try { localStorage.setItem('mzd-site-lang', targetLang); } catch (_) {}
        }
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
})();
