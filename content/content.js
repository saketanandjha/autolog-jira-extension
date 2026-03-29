// ====================================================
// AutoLog v2 — content.js (FINAL CORRECTED)
// Runs on *.atlassian.net pages
// ====================================================

(function () {
  'use strict';

  var FAB_ID = 'autolog-fab';
  var PANEL_ID = 'autolog-panel';
  var isInjected = false;

  // Detect if we're on a Jira issue page
  function getCurrentIssueKey() {
    // URL patterns: /browse/PROJ-123 or ?selectedIssue=PROJ-123
    var url = window.location.href;
    var m = url.match(/\/browse\/([A-Z][A-Z0-9]+-\d+)/) ||
      url.match(/selectedIssue=([A-Z][A-Z0-9]+-\d+)/);
    return m ? m[1] : null;
  }

  // Get issue summary from page
  function getIssueSummary() {
    // Try common Jira selectors
    var selectors = [
      '[data-testid="issue.views.issue-base.foundation.summary.heading"]',
      '#summary-val',
      'h1[data-testid*="summary"]',
      '.ghx-summary',
      'h1'
    ];

    for (var i = 0; i < selectors.length; i++) {
      var el = document.querySelector(selectors[i]);
      if (el && el.textContent.trim()) {
        return el.textContent.trim().substring(0, 100);
      }
    }
    return '';
  }

  // Inject FAB (Floating Action Button)
  function injectFAB() {
    if (isInjected || document.getElementById(FAB_ID)) return;

    var issueKey = getCurrentIssueKey();
    if (!issueKey) return;

    var fab = document.createElement('button');
    fab.id = FAB_ID;
    fab.textContent = '⚡';
    fab.title = 'AutoLog — Quick Log';
    fab.addEventListener('click', function (e) {
      e.stopPropagation();
      togglePanel(issueKey);
    });

    document.body.appendChild(fab);
    isInjected = true;
  }

  // Toggle quick-log panel
  function togglePanel(issueKey) {
    var existing = document.getElementById(PANEL_ID);
    if (existing) {
      existing.remove();
      return;
    }

    var summary = getIssueSummary();

    var panel = document.createElement('div');
    panel.id = PANEL_ID;
    panel.innerHTML =
      '<div class="autolog-panel-header">' +
      '  <span>⚡ AutoLog</span>' +
      '  <button class="autolog-panel-close" id="autolog-panel-close">✕</button>' +
      '</div>' +
      '<div class="autolog-panel-body">' +
      '  <div class="autolog-panel-field">' +
      '    <label>Issue</label>' +
      '    <input type="text" id="autolog-panel-issue" value="' + escHtml(issueKey) + '" readonly>' +
      '  </div>' +
      '  <div class="autolog-panel-field">' +
      '    <label>Time</label>' +
      '    <input type="text" id="autolog-panel-time" placeholder="2h 30m">' +
      '  </div>' +
      '  <div class="autolog-panel-chips">' +
      '    <button class="autolog-chip" data-time="30m">30m</button>' +
      '    <button class="autolog-chip" data-time="1h">1h</button>' +
      '    <button class="autolog-chip" data-time="2h">2h</button>' +
      '    <button class="autolog-chip" data-time="4h">4h</button>' +
      '    <button class="autolog-chip" data-time="8h">8h</button>' +
      '  </div>' +
      '  <div class="autolog-panel-field">' +
      '    <label>Description</label>' +
      '    <input type="text" id="autolog-panel-desc" placeholder="What did you work on?" value="' + escHtml(summary) + '">' +
      '  </div>' +
      '  <div class="autolog-panel-field">' +
      '    <label>Date</label>' +
      '    <input type="date" id="autolog-panel-date" value="' + getTodayISO() + '">' +
      '  </div>' +
      '  <button id="autolog-panel-log-btn" class="autolog-panel-btn">Log to Jira</button>' +
      '  <div id="autolog-panel-status" class="autolog-panel-status"></div>' +
      '</div>';

    document.body.appendChild(panel);

    // Event listeners
    document.getElementById('autolog-panel-close')
  .addEventListener('click', function () {
    panel.remove();
  });

    panel.querySelectorAll('.autolog-chip').forEach(function (chip) {
      chip.addEventListener('click', function () {
        panel.querySelectorAll('.autolog-chip').forEach(function (c) {
          c.classList.remove('active');
        });
        chip.classList.add('active');
        document.getElementById('autolog-panel-time').value = chip.dataset.time;
      });
    });

    document.getElementById('autolog-panel-log-btn')
  .addEventListener('click', function () {
    logFromPanel();
  });

    // Close on outside click
    setTimeout(function () {
      document.addEventListener('click', closePanelOnOutside);
    }, 100);
  }

  function closePanelOnOutside(e) {
    var panel = document.getElementById(PANEL_ID);
    var fab = document.getElementById(FAB_ID);
    if (panel && !panel.contains(e.target) && fab && !fab.contains(e.target)) {
      panel.remove();
      document.removeEventListener('click', closePanelOnOutside);
    }
  }

  function logFromPanel() {
    var issue = document.getElementById('autolog-panel-issue').value.trim();
    var timeStr = document.getElementById('autolog-panel-time').value.trim();
    var desc = document.getElementById('autolog-panel-desc').value.trim();
    var date = document.getElementById('autolog-panel-date').value;
    var status = document.getElementById('autolog-panel-status');
    var btn = document.getElementById('autolog-panel-log-btn');

    if (!issue || !timeStr) {
      status.textContent = '⚠️ Enter issue key and time.';
      status.className = 'autolog-panel-status warning';
      return;
    }

    var minutes = parseTimeToMinutes(timeStr);
    if (minutes <= 0) {
      status.textContent = '⚠️ Invalid time format.';
      status.className = 'autolog-panel-status warning';
      return;
    }

    btn.disabled = true;
    btn.textContent = '⏳ Logging...';
    status.textContent = '';

    chrome.storage.local.get('autolog_settings', function (data) {
      var settings = data.autolog_settings || {};

      if (!settings.jiraDomain || !settings.jiraEmail || !settings.jiraToken) {
        status.textContent = '❌ Configure Jira in extension settings first.';
        status.className = 'autolog-panel-status error';
        btn.disabled = false;
        btn.textContent = 'Log to Jira';
        return;
      }

      var domain = sanitizeDomain(settings.jiraDomain);
      var baseUrl = 'https://' + domain + '.atlassian.net';
      var auth = 'Basic ' + unicodeBtoa(settings.jiraEmail + ':' + settings.jiraToken);

      fetch(baseUrl + '/rest/api/3/issue/' + issue + '/worklog', {
        method: 'POST',
        headers: {
          'Authorization': auth,
          'Content-Type': 'application/json'
        },
        body: JSON.stringify({
          timeSpentSeconds: minutes * 60,
          comment: {
            type: 'doc',
            version: 1,
            content: [{
              type: 'paragraph',
              content: [{
                type: 'text',
                text: desc || 'Worked on this issue.'
              }]
            }]
          },
          started: (date || getTodayISO()) + 'T00:00:00.000+0000'
        })
      }).then(function (r) {
        if (r.ok) {
          status.textContent = '✅ Logged ' + timeStr + ' to ' + issue;
          status.className = 'autolog-panel-status success';
          btn.textContent = 'Logged!';

          // Update local storage
          var sk = 'autolog_daily_' + (date || getTodayISO());
          chrome.storage.local.get(sk, function (ld) {
            var current = ld[sk] || 0;
            var saveObj = {};
            saveObj[sk] = current + minutes;
            chrome.storage.local.set(saveObj);
          });

          // Reset after delay
          setTimeout(function () {
            btn.disabled = false;
            btn.textContent = 'Log to Jira';
            document.getElementById('autolog-panel-time').value = '';
            panel_querySelectorAll_chips_reset();
          }, 2000);

        } else {
          r.text().then(function (body) {
            var errMsg = 'HTTP ' + r.status;
            try {
              var errJson = JSON.parse(body);
              if (errJson.errorMessages && errJson.errorMessages.length > 0) {
                errMsg = errJson.errorMessages[0];
              }
            } catch (e) { }
            status.textContent = '❌ ' + errMsg;
            status.className = 'autolog-panel-status error';
            btn.disabled = false;
            btn.textContent = 'Log to Jira';
          });
        }
      }).catch(function (err) {
        status.textContent = '❌ ' + err.message;
        status.className = 'autolog-panel-status error';
        btn.disabled = false;
        btn.textContent = 'Log to Jira';
      });
    });
  }

  function panel_querySelectorAll_chips_reset() {
    var panel = document.getElementById(PANEL_ID);
    if (panel) {
      panel.querySelectorAll('.autolog-chip').forEach(function (c) {
        c.classList.remove('active');
      });
    }
  }

  // ===== HELPERS =====
    function parseTimeToMinutes(str) {
    if (!str) return 0;
    str = str.trim();
    var total = 0;

    var hM = str.match(/([\d.]+)\s*h/i);
    if (hM) {
      total += parseFloat(hM[1]) * 60;
    }

    var mM = str.match(/(\d+)\s*m(?:in)?(?:s|utes?)?\b/i);
    if (mM) {
      total += parseInt(mM[1]);
    }

    if (!hM && !mM) {
      var n = parseFloat(str);
      if (!isNaN(n)) {
        total = n * 60;
      }
    }

    return Math.round(total);
  }

  function getTodayISO() {
    var d = new Date();
    return d.getFullYear() + '-' +
      String(d.getMonth() + 1).padStart(2, '0') + '-' +
      String(d.getDate()).padStart(2, '0');
  }

  function sanitizeDomain(domain) {
    return (domain || '').trim()
      .replace(/^https?:\/\//i, '')
      .replace(/\.atlassian\.net\/?$/i, '')
      .replace(/\/+$/, '')
      .trim();
  }

  function unicodeBtoa(str) {
    try {
      return btoa(unescape(encodeURIComponent(str)));
    } catch (e) {
      return btoa(str);
    }
  }

  function escHtml(s) {
    return (s || '')
      .replace(/&/g, '&amp;')
      .replace(/"/g, '&quot;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;');
  }

  // ===== OBSERVER =====
  // Re-inject FAB on SPA navigation (Jira uses pushState)
  var lastUrl = location.href;

  function checkUrlChange() {
    if (location.href !== lastUrl) {
      lastUrl = location.href;
      isInjected = false;

      // Remove old FAB and panel
      var oldFab = document.getElementById(FAB_ID);
      if (oldFab) oldFab.remove();

      var oldPanel = document.getElementById(PANEL_ID);
      if (oldPanel) oldPanel.remove();

      // Re-inject after a short delay (DOM needs to settle)
      setTimeout(function () {
        injectFAB();
      }, 1000);
    }
  }

  // Listen for pushState/popState navigation
  var origPushState = history.pushState;
  history.pushState = function () {
    origPushState.apply(this, arguments);
    setTimeout(checkUrlChange, 300);
  };

  var origReplaceState = history.replaceState;
  history.replaceState = function () {
    origReplaceState.apply(this, arguments);
    setTimeout(checkUrlChange, 300);
  };

  window.addEventListener('popstate', function () {
    setTimeout(checkUrlChange, 300);
  });

  // Also use MutationObserver as fallback for Jira's SPA transitions
  var observer = new MutationObserver(function () {
    checkUrlChange();
  });

  observer.observe(document.documentElement, {
    childList: true,
    subtree: true
  });

  // Debounce the observer to avoid excessive checks
  var fabCheckTimer = null;
  var debouncedObserver = new MutationObserver(function () {
    if (fabCheckTimer) clearTimeout(fabCheckTimer);
    fabCheckTimer = setTimeout(function () {
      if (!document.getElementById(FAB_ID)) {
        isInjected = false;
        injectFAB();
      }
    }, 2000);
  });

  // Initial injection
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', function () {
      setTimeout(injectFAB, 1500);
      debouncedObserver.observe(document.body, { childList: true, subtree: true });
    });
  } else {
    setTimeout(injectFAB, 1500);
    if (document.body) {
      debouncedObserver.observe(document.body, { childList: true, subtree: true });
    }
  }

  // Disconnect the aggressive observer after initial setup
  setTimeout(function () {
    observer.disconnect();
  }, 10000);

})();