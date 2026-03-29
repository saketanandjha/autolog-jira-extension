// ====================================================
// AutoLog v2 — license.js (WHITELIST + EMAIL TRIAL + GUMROAD)
// ====================================================

(function () {
  'use strict';

  var WHITELISTED_EMAILS = [
    'saket.anand@taxgenie.in',
    'admin@taxgenie.in'
  ];

  var GUMROAD_PRODUCT_ID = 'sPMfDQWRh5I5_rMgUDO1Dg==';

  function normalizeEmail(email) {
    return (email || '').trim().toLowerCase();
  }

  function isWhitelisted(email) {
    var normalized = normalizeEmail(email);
    if (!normalized) return false;

    for (var i = 0; i < WHITELISTED_EMAILS.length; i++) {
      if (normalizeEmail(WHITELISTED_EMAILS[i]) === normalized) {
        return true;
      }
    }
    return false;
  }

  var LicenseManager = {

    check: function () {
      return new Promise(function (resolve) {

        chrome.storage.local.get('autolog_settings', function (data) {
          var settings = data.autolog_settings || {};
          var email = settings.jiraEmail;

          if (!email) {
            resolve({ status: 'no_email' });
            return;
          }

          email = normalizeEmail(email);

          // ====================================================
          // 🔥 1. WHITELIST (always allowed)
          // ====================================================
          if (isWhitelisted(email)) {
            resolve({ status: 'active', email: email, source: 'whitelist' });
            return;
          }

          // ====================================================
          // 🔥 2. EMAIL-BOUND TRIAL
          // ====================================================
          var trialKey = 'autolog_trial_' + email;

          chrome.storage.local.get(trialKey, function (t) {
            var trial = t[trialKey];

            if (!trial) {
              var newTrial = {
                start: Date.now(),
                days: 3,
                email: email
              };

              var saveObj = {};
              saveObj[trialKey] = newTrial;

              chrome.storage.local.set(saveObj);

              resolve({ status: 'active', email: email, source: 'trial' });
              return;
            }

            var elapsed = (Date.now() - trial.start) / (1000 * 60 * 60 * 24);

            if (elapsed <= trial.days) {
              resolve({ status: 'active', email: email, source: 'trial' });
              return;
            }

            // ====================================================
            // 🔥 3. LICENSE CHECK (ONLY AFTER TRIAL EXPIRES)
            // ====================================================
            chrome.storage.sync.get('autolog_license', function (licData) {
              var license = licData.autolog_license;

              if (license && license.valid) {

                var oneDay = 24 * 60 * 60 * 1000;

                if (!license.verifiedAt || (Date.now() - license.verifiedAt > oneDay)) {

                  fetch('https://api.gumroad.com/v2/licenses/verify', {
                    method: 'POST',
                    headers: {
                      'Content-Type': 'application/x-www-form-urlencoded'
                    },
                    body: new URLSearchParams({
                      product_id: GUMROAD_PRODUCT_ID,
                      license_key: license.key
                    })
                  })
                  .then(function (res) { return res.json(); })
                  .then(function (data) {

                    if (data.success) {
                      license.verifiedAt = Date.now();
                      chrome.storage.sync.set({ autolog_license: license });

                      resolve({ status: 'active', email: email, source: 'license' });
                    } else {
                      resolve({ status: 'blocked', email: email });
                    }

                  })
                  .catch(function () {
                    resolve({ status: 'active', email: email, source: 'license-offline' });
                  });

                  return;
                }

                resolve({ status: 'active', email: email, source: 'license' });
                return;
              }

              // ❌ No trial + no license
              resolve({ status: 'blocked', email: email });
            });

          });

        });

      });
    },

    verifyAndCheck: function (domain, email, token) {
      return new Promise(function (resolve) {

        if (!isWhitelisted(email)) {
          resolve({
            valid: false,
            error: 'This email (' + email + ') is not authorized to use AutoLog.'
          });
          return;
        }

        var baseUrl = 'https://' + domain + '.atlassian.net';
        var auth = 'Basic ' + unicodeBtoa(email + ':' + token);

        fetch(baseUrl + '/rest/api/3/myself', {
          headers: {
            'Authorization': auth,
            'Content-Type': 'application/json'
          }
        }).then(function (r) {
          if (!r.ok) throw new Error('HTTP ' + r.status);
          return r.json();
        }).then(function (user) {

          var jiraEmail = normalizeEmail(user.emailAddress);
          var configEmail = normalizeEmail(email);

          if (jiraEmail && jiraEmail !== configEmail && !isWhitelisted(jiraEmail)) {
            resolve({
              valid: false,
              error: 'Jira account email (' + user.emailAddress + ') is not whitelisted.'
            });
            return;
          }

          resolve({
            valid: true,
            user: user
          });

        }).catch(function (err) {
          resolve({
            valid: false,
            error: 'Connection failed: ' + err.message
          });
        });
      });
    },

    isAllowed: function (email) {
      return isWhitelisted(email);
    },

    getWhitelist: function () {
      return WHITELISTED_EMAILS.slice();
    },

    activate: function (licenseKey) {
      return fetch('https://api.gumroad.com/v2/licenses/verify', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/x-www-form-urlencoded'
        },
        body: new URLSearchParams({
          product_id: GUMROAD_PRODUCT_ID,
          license_key: licenseKey
        })
      })
      .then(function (res) { return res.json(); })
      .then(function (data) {

        if (data.success) {

          if (data.uses > 3) {
            return { valid: false, error: 'License used on too many devices' };
          }

          chrome.storage.sync.set({
            autolog_license: {
              key: licenseKey,
              valid: true,
              uses: data.uses || 1,
              verifiedAt: Date.now()
            }
          });

          return { valid: true };

        } else {
          return { valid: false, error: 'Invalid license key' };
        }
      })
      .catch(function () {
        return { valid: false, error: 'Network error' };
      });
    },

    deactivate: function () {
      return Promise.resolve({ ok: true });
    }
  };

  function unicodeBtoa(str) {
    try {
      return btoa(unescape(encodeURIComponent(str)));
    } catch (e) {
      return btoa(str);
    }
  }

  window.LicenseManager = LicenseManager;

})();