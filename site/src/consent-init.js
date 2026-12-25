(function () {
  'use strict';

  window.dataLayer = window.dataLayer || [];
  if (typeof window.gtag !== 'function') {
    window.gtag = function gtag() {
      window.dataLayer.push(arguments);
    };
  }

  var granted = false;
  try {
    granted = window.localStorage.getItem('mzd_analytics_consent') === 'granted';
  } catch (_) {
    granted = false;
  }

  // Google Consent Mode v2 default: deny analytics and ad storage before the Google tag runs.
  window.gtag('consent', 'default', {
    ad_storage: 'denied',
    ad_user_data: 'denied',
    ad_personalization: 'denied',
    analytics_storage: granted ? 'granted' : 'denied',
    functionality_storage: 'denied',
    personalization_storage: 'denied',
    security_storage: 'granted',
    wait_for_update: 500
  });
  window.gtag('set', 'ads_data_redaction', true);
  window.gtag('js', new Date());

  var currentScript = document.currentScript;
  var tagId = currentScript ? (currentScript.getAttribute('data-google-tag-id') || '').trim() : '';
  if (tagId && !/^GTM-/i.test(tagId)) {
    window.gtag('config', tagId);
  }
})();
