// ====================================================
// AutoLog v2 — popup.js (FINAL — SYNC FIX + WHITELIST)
// ====================================================

(function () {
  'use strict';

  var settings = {};
  var extractedEntries = [];
  var accountIdCache = null;
  var toastTimer = null;
  var calYear, calMonth, calSelectedDate;
  var isSyncing = false;

  // ===== ERROR HANDLERS =====
  window.onerror = function (msg, url, line) {
    console.error('AutoLog popup error:', msg, 'line', line);
    showErrorFallback(msg + ' (line ' + line + ')');
  };

  window.addEventListener('unhandledrejection', function (event) {
    console.error('AutoLog unhandled rejection:', event.reason);
  });

  function showErrorFallback(msg) {
    var fb = document.getElementById('error-fallback');
    if (fb) fb.style.display = 'block';
    var em = document.getElementById('error-msg');
    if (em) em.textContent = msg;
  }

  // ===== INIT =====
document.addEventListener('DOMContentLoaded', function () {
  try {

    // Reload button
    var reloadBtn = document.getElementById("reload-btn");
    if (reloadBtn) {
      reloadBtn.addEventListener("click", function () {
        location.reload();
      });
    }

    loadSettings(function () {

      // ✅ ONLY ONE whitelist check
      checkTrialStatus(function (trial) {

  // ✅ If trial active → allow usage
  if (trial.active) {
    showTrialBanner(trial.remaining);

    // Continue normal flow
    if (!settings.jiraDomain || !settings.jiraEmail || !settings.jiraToken) {
      showSetupBanner();
      return;
    }

    showMainApp();
    return;
  }

  // ❌ Trial expired → check license
  checkWhitelist(function (allowed) {
    if (!allowed) return;

    if (!settings.jiraDomain || !settings.jiraEmail || !settings.jiraToken) {
      showSetupBanner();
      return;
    }

    showMainApp();
  });

});
  function showTrialBanner(daysLeft) {
  var banner = document.getElementById('trial-banner');
  if (!banner) return;

  banner.style.display = 'block';
  banner.textContent = '🔥 Free Trial: ' + daysLeft + ' day(s) left';
}

    });

  } catch (err) {
    showErrorFallback(err.message);
  }
});

  function loadSettings(cb) {
    chrome.storage.local.get('autolog_settings', function (d) {
      settings = d.autolog_settings || {};
      if (cb) cb();
    });
  }

// ====================================================
// TRIAL MANAGER (EMAIL-BOUND)
// ====================================================
var TRIAL_DAYS = 3;

function checkTrialStatus(cb) {
  chrome.storage.local.get(['autolog_trial'], function (data) {
    var trial = data.autolog_trial;
    var currentEmail = (settings.jiraEmail || '').trim().toLowerCase();

    // ❗ No email yet → don't start trial
    if (!currentEmail) {
      cb({ active: true, remaining: TRIAL_DAYS });
      return;
    }

    // ====================================================
    // 🔥 FIRST TIME → START TRIAL (BOUND TO EMAIL)
    // ====================================================
    if (!trial) {
      var start = Date.now();
      var newTrial = {
        startDate: start,
        days: TRIAL_DAYS,
        email: currentEmail // 🔥 bind to email
      };

      chrome.storage.local.set({ autolog_trial: newTrial }, function () {
        cb({ active: true, remaining: TRIAL_DAYS });
      });
      return;
    }

    // ====================================================
    // 🔥 EMAIL CHANGED → RESET TRIAL (NEW USER)
    // ====================================================
    if (trial.email !== currentEmail) {
      var resetTrial = {
        startDate: Date.now(),
        days: TRIAL_DAYS,
        email: currentEmail
      };

      chrome.storage.local.set({ autolog_trial: resetTrial }, function () {
        cb({ active: true, remaining: TRIAL_DAYS });
      });
      return;
    }

    // ====================================================
    // ⏱ NORMAL TRIAL FLOW
    // ====================================================
    var now = Date.now();
    var elapsedDays = Math.floor((now - trial.startDate) / (1000 * 60 * 60 * 24));
    var remaining = trial.days - elapsedDays;

    if (remaining > 0) {
      cb({ active: true, remaining: remaining });
    } else {
      cb({ active: false, remaining: 0 });
    }
  });
}

  // ===== WHITELIST CHECK =====
  function checkWhitelist(cb) {
    if (typeof LicenseManager === 'undefined') {
      cb(true);
      return;
    }

    LicenseManager.check().then(function (result) {
      if (result.status === 'active') {
        cb(true);
        return;
      }

      if (result.status === 'no_email') {
        // No email yet — let setup handle it
        showSetupBanner();
        cb(false);
        return;
      }

      if (result.status === 'blocked') {
        showBlockedGate(result.email);
        cb(false);
        return;
      }

      // Unknown status — allow
      cb(true);
    }).catch(function (err) {
      console.error('Whitelist check failed:', err);
      cb(true); // Fail open
    });
  }

  function showBlockedGate(email) {
  hideAll();

  var gate = document.getElementById('license-gate');
  if (gate) gate.style.display = 'flex';

  // ====================================================
  // 🔥 MESSAGE (UPDATED — TRIAL + ACCESS)
  // ====================================================
  var msg = document.getElementById('gate-message');
  if (msg) {
    msg.textContent =
      '⛔ Trial expired or access restricted for "' +
      (email || 'unknown') +
      '". Please activate your license to continue.';
  }

  // ====================================================
  // 🔑 LICENSE INPUT
  // ====================================================
  var keyInput = document.getElementById('gate-key-input');
  if (keyInput) {
    keyInput.style.display = 'block';
    keyInput.placeholder = 'Paste your license key here...';
  }

  // ====================================================
  // 🚀 ACTIVATE BUTTON
  // ====================================================
  var activateBtn = document.getElementById('gate-activate-btn');

  if (activateBtn) {
    activateBtn.style.display = 'block';

    // Prevent duplicate bindings
    activateBtn.onclick = null;

    activateBtn.onclick = function () {
      var input = document.getElementById('gate-key-input');
      var key = (input.value || '').trim();

      if (!key) {
        showToast('Enter license key', 'warning');
        return;
      }

      activateBtn.disabled = true;
      activateBtn.textContent = '⏳ Verifying...';

      LicenseManager.activate(key).then(function (result) {
        activateBtn.disabled = false;
        activateBtn.textContent = 'Activate';

        if (result.valid) {
          showToast('✅ License activated!', 'success');
          showMainApp();
        } else {
          showToast(result.error || 'Activation failed', 'error');
        }
      });
    };
  }

  // ====================================================
  // 💰 BUY CTA (IMPROVED UI)
  // ====================================================
  var status = document.getElementById('gate-status');
  if (status) {
    status.innerHTML = `
      <div style="text-align:center;">
        <p style="margin-bottom:10px;">
          Unlock full access to AutoLog 🚀
        </p>

        <a href="https://saketanand.gumroad.com/l/jira_autolog"
           target="_blank"
           class="btn-primary"
           style="display:inline-block;margin-bottom:10px;">
          💳 Buy License ₹99
        </a>

        <div style="font-size:12px;opacity:0.7;">
          One-time payment • Lifetime access
        </div>
      </div>
    `;
    status.className = 'gate-status';
  }

  // ====================================================
  // 🔥 OPTIONAL: AUTO OPEN BUY PAGE (HIGH CONVERSION)
  // ====================================================
  setTimeout(function () {
    window.open(
      'https://saketanand.gumroad.com/l/jira_autolog',
      '_blank'
    );
  }, 2000);
}

  function showSetupBanner() {
    hideAll();

    var banner = document.getElementById('setup-banner');
    if (banner) banner.style.display = 'block';

    // 🔥 ALWAYS rebind (important after reload)
    var startBtn = document.getElementById('setup-start-btn');
    if (startBtn) {
      startBtn.onclick = null; // clear old
      startBtn.onclick = function () {
        chrome.tabs.create({
          url: chrome.runtime.getURL('onboarding/onboarding.html')
        });
      };
    }

    var advBtn = document.getElementById('setup-advanced-btn');
    if (advBtn) {
      advBtn.onclick = null;
      advBtn.onclick = function () {
        chrome.runtime.openOptionsPage();
      };
    }
  }

  function hideAll() {
    ['license-gate', 'setup-banner', 'main-app', 'error-fallback'].forEach(function (id) {
      var el = document.getElementById(id);
      if (el) el.style.display = 'none';
    });
  }

  // ===== SHOW MAIN APP =====
  function showMainApp() {
    hideAll();
    document.getElementById('main-app').style.display = 'block';

    updateUserInfoBar();
    initTabs();
    initCalendar();
    initExtract();
    initBatch();
    initQuick();
    initTemplates();
    detectCurrentTicket();

    syncAndUpdateTracker(false);
    loadWeeklyView();

    document.getElementById('sync-btn').onclick = function () {
      syncAndUpdateTracker(true);
    };
    document.getElementById('settings-btn').onclick = function () {
      chrome.runtime.openOptionsPage();
    };
  }
// ====================================================
// 🔥 SHOW TRIAL BANNER
// ====================================================
chrome.storage.local.get('autolog_trial', function (t) {
  var trial = t.autolog_trial;
  var banner = document.getElementById('trial-banner');

  if (!trial || !banner) return;

  var daysLeft = Math.ceil(
    trial.days - ((Date.now() - trial.start) / (1000 * 60 * 60 * 24))
  );

  if (daysLeft > 0) {
    banner.style.display = 'block';
    banner.textContent = '🔥 Trial: ' + daysLeft + ' days remaining';
  } else {
    banner.style.display = 'block';
    banner.textContent = '⛔ Trial expired — please activate license';
  }
});

  // ====================================================
  // IDENTITY
  // ====================================================
  function updateUserInfoBar() {
    chrome.storage.sync.get(['atlassian_email', 'atlassian_name'], function (sync) {
      var dateEl = document.getElementById('uib-date');
      var nameEl = document.getElementById('uib-name');
      var emailEl = document.getElementById('uib-email');

      if (dateEl) {
        dateEl.textContent = new Date().toLocaleDateString('en-IN', {
          day: '2-digit', month: 'short', year: 'numeric'
        });
      }

      var email = sync.atlassian_email || settings.jiraEmail || '';
      if (emailEl) emailEl.textContent = email;

      if (sync.atlassian_name && nameEl) {
        nameEl.textContent = sync.atlassian_name;
      } else if (nameEl) {
        safeFetch(getJiraBaseUrl() + '/rest/api/3/myself', {
          headers: { 'Authorization': getJiraAuth(), 'Content-Type': 'application/json' }
        }).then(function (r) {
          return r && r.ok ? r.json() : null;
        }).then(function (user) {
          if (user && user.displayName) {
            chrome.storage.sync.set({ atlassian_name: user.displayName });
            nameEl.textContent = user.displayName;
          } else {
            nameEl.textContent = 'User';
          }
        }).catch(function () {
          nameEl.textContent = 'User';
        });
      }
    });
  }

  // ====================================================
  // HELPERS
  // ====================================================
  function unicodeBtoa(str) {
    try { return btoa(unescape(encodeURIComponent(str))); }
    catch (e) { return btoa(str); }
  }

  function getJiraAuth() {
    return 'Basic ' + unicodeBtoa(settings.jiraEmail + ':' + settings.jiraToken);
  }

  function getJiraBaseUrl() {
    var domain = (settings.jiraDomain || '').trim()
      .replace(/^https?:\/\//i, '')
      .replace(/\.atlassian\.net\/?$/i, '')
      .replace(/\/+$/, '')
      .trim();
    return 'https://' + domain + '.atlassian.net';
  }

  function safeFetch(url, options, timeoutMs) {
    timeoutMs = timeoutMs || 15000;
    return new Promise(function (resolve, reject) {
      var timer = setTimeout(function () {
        reject(new Error('Request timed out'));
      }, timeoutMs);

      fetch(url, options).then(function (response) {
        clearTimeout(timer);
        resolve(response);
      }).catch(function (err) {
        clearTimeout(timer);
        reject(err);
      });
    });
  }

  function getTodayDate() {
    var tz = settings.timezone || Intl.DateTimeFormat().resolvedOptions().timeZone;
    try { return new Date().toLocaleDateString('en-CA', { timeZone: tz }); }
    catch (e) { return fmtISO(new Date()); }
  }

  function fmtISO(d) {
    return d.getFullYear() + '-' +
      String(d.getMonth() + 1).padStart(2, '0') + '-' +
      String(d.getDate()).padStart(2, '0');
  }

  function formatMinutes(min) {
    if (min <= 0) return '0m';
    var h = Math.floor(min / 60);
    var m = min % 60;
    if (h === 0) return m + 'm';
    if (m === 0) return h + 'h';
    return h + 'h ' + m + 'm';
  }

  function parseTimeToMinutes(str) {
    if (!str) return 0;
    str = str.trim();
    var total = 0;
    var hM = str.match(/([\d.]+)\s*h/i);
    if (hM) total += parseFloat(hM[1]) * 60;
    var mM = str.match(/(\d+)\s*m(?:in)?(?:s|utes?)?\b/i);
    if (mM) total += parseInt(mM[1]);
    if (!hM && !mM) {
      var n = parseFloat(str);
      if (!isNaN(n)) total = n * 60;
    }
    return Math.round(total);
  }

  function escHtml(s) {
    return (s || '').replace(/&/g, '&amp;').replace(/"/g, '&quot;')
      .replace(/</g, '&lt;').replace(/>/g, '&gt;');
  }

  function escapeRegex(str) {
    return str.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  }

  // ====================================================
  // TABS & CALENDAR
  // ====================================================
  function initTabs() {
    var btns = document.querySelectorAll('.tab-btn');
    btns.forEach(function (b) {
      b.onclick = function () {
        btns.forEach(function (x) { x.classList.remove('active'); });
        document.querySelectorAll('.tab-panel').forEach(function (p) { p.classList.remove('active'); });
        b.classList.add('active');
        var panel = document.getElementById('tab-' + b.dataset.tab);
        if (panel) panel.classList.add('active');
      };
    });
  }

  function initCalendar() {
    var today = new Date();
    calYear = today.getFullYear();
    calMonth = today.getMonth();
    calSelectedDate = getTodayDate();

    document.getElementById('cal-bar').onclick = function () {
      var cb = document.getElementById('cal-body');
      var ca = document.getElementById('cal-bar-action');
      var isHidden = cb.style.display === 'none';
      cb.style.display = isHidden ? 'block' : 'none';
      if (ca) ca.classList.toggle('open', isHidden);
    };

    document.getElementById('cal-prev').onclick = function (e) {
      e.stopPropagation();
      calMonth--;
      if (calMonth < 0) { calMonth = 11; calYear--; }
      renderCalendar();
    };

    document.getElementById('cal-next').onclick = function (e) {
      e.stopPropagation();
      calMonth++;
      if (calMonth > 11) { calMonth = 0; calYear++; }
      renderCalendar();
    };

    document.getElementById('cal-today-btn').onclick = function (e) {
      e.stopPropagation();
      var t = new Date();
      calYear = t.getFullYear();
      calMonth = t.getMonth();
      calSelectedDate = getTodayDate();
      renderCalendar();
      setTimeout(function () {
        document.getElementById('cal-body').style.display = 'none';
        var ai = document.getElementById('cal-bar-action');
        if (ai) ai.classList.remove('open');
      }, 150);
    };

    renderCalendar();
    updateCalSelectedDisplay();
  }

  function renderCalendar() {
    var grid = document.getElementById('cal-grid');
    var label = document.getElementById('cal-month-label');
    var todayStr = getTodayDate();
    var months = ['January','February','March','April','May','June','July','August','September','October','November','December'];
    label.textContent = months[calMonth] + ' ' + calYear;

    var html = '';
    ['Mo','Tu','We','Th','Fr','Sa','Su'].forEach(function (dn) {
      html += '<div class="cal-day-header">' + dn + '</div>';
    });

    var firstDay = new Date(calYear, calMonth, 1);
    var startDay = firstDay.getDay() === 0 ? 6 : firstDay.getDay() - 1;
    var daysInMonth = new Date(calYear, calMonth + 1, 0).getDate();
    var prevMonthDays = new Date(calYear, calMonth, 0).getDate();

    for (var p = startDay - 1; p >= 0; p--) {
      var pDay = prevMonthDays - p;
      var pM = calMonth === 0 ? 11 : calMonth - 1;
      var pY = calMonth === 0 ? calYear - 1 : calYear;
      var ds = pY + '-' + String(pM + 1).padStart(2, '0') + '-' + String(pDay).padStart(2, '0');
      html += '<button class="cal-day other-month" data-date="' + ds + '">' + pDay + '</button>';
    }

    for (var d = 1; d <= daysInMonth; d++) {
      var ds2 = calYear + '-' + String(calMonth + 1).padStart(2, '0') + '-' + String(d).padStart(2, '0');
      var cls = 'cal-day';
      if (ds2 === todayStr) cls += ' today';
      if (ds2 === calSelectedDate) cls += ' selected';
      html += '<button class="' + cls + '" data-date="' + ds2 + '">' + d + '</button>';
    }

    var totalCells = startDay + daysInMonth;
    var remaining = totalCells % 7 === 0 ? 0 : 7 - (totalCells % 7);
    for (var n = 1; n <= remaining; n++) {
      var nM = calMonth + 1;
      var nY = calYear;
      if (nM > 11) { nM = 0; nY++; }
      var nds = nY + '-' + String(nM + 1).padStart(2, '0') + '-' + String(n).padStart(2, '0');
      html += '<button class="cal-day other-month" data-date="' + nds + '">' + n + '</button>';
    }

    grid.innerHTML = html;

    grid.querySelectorAll('.cal-day').forEach(function (btn) {
      btn.addEventListener('click', function (e) {
        e.stopPropagation();
        calSelectedDate = btn.dataset.date;
        grid.querySelectorAll('.cal-day').forEach(function (b) { b.classList.remove('selected'); });
        btn.classList.add('selected');
        updateCalSelectedDisplay();
        extractedEntries.forEach(function (entry) { entry.date = calSelectedDate; });
        if (extractedEntries.length > 0) renderExtractPreview();
        setTimeout(function () {
          document.getElementById('cal-body').style.display = 'none';
          var ai = document.getElementById('cal-bar-action');
          if (ai) ai.classList.remove('open');
        }, 150);
      });
    });

    updateCalSelectedDisplay();
    markDaysWithLogs();
  }

  function updateCalSelectedDisplay() {
    var d = new Date(calSelectedDate + 'T00:00:00');
    if (isNaN(d.getTime())) return;
    var barText = document.getElementById('cal-bar-text');
    if (barText) {
      barText.textContent = d.toLocaleDateString('en-US', {
        weekday: 'short', month: 'short', day: 'numeric', year: 'numeric'
      });
    }
  }

  function markDaysWithLogs() {
    var dayBtns = document.querySelectorAll('.cal-day[data-date]');
    var keys = [];
    dayBtns.forEach(function (btn) { keys.push('autolog_daily_' + btn.dataset.date); });
    if (keys.length === 0) return;
    chrome.storage.local.get(keys, function (data) {
      dayBtns.forEach(function (btn) {
        if ((data['autolog_daily_' + btn.dataset.date] || 0) > 0) {
          btn.classList.add('has-log');
        }
      });
    });
  }

  // ====================================================
  // JIRA SYNC — FIXED WITH FALLBACK + ERROR DETAILS
  // ====================================================
  function getAccountId(cb) {
    if (accountIdCache) { cb(accountIdCache); return; }

    safeFetch(getJiraBaseUrl() + '/rest/api/3/myself', {
      cache: 'no-store',
      headers: { 'Authorization': getJiraAuth(), 'Content-Type': 'application/json' }
    }).then(function (r) {
      if (!r.ok) {
        console.error('AutoLog: /myself failed with HTTP', r.status);
        return null;
      }
      return r.json();
    }).then(function (d) {
      if (d && d.accountId) {
        accountIdCache = d.accountId;
        chrome.storage.sync.set({
          atlassian_account_id: d.accountId,
          atlassian_email: d.emailAddress || settings.jiraEmail
        });
        cb(d.accountId);
      } else {
        console.error('AutoLog: /myself returned no accountId');
        cb(null);
      }
    }).catch(function (err) {
      console.error('AutoLog: /myself error:', err.message);
      cb(null);
    });
  }

  function fetchJiraLoggedMinutes(dateStr, cb) {
    getAccountId(function (accountId) {
      if (!accountId) {
        console.error('AutoLog sync: No accountId, cannot fetch worklogs');
        cb(null, 'Could not authenticate. Check API token.');
        return;
      }

      // Try JQL-based approach first
      var jql = encodeURIComponent('worklogAuthor=currentUser() AND worklogDate="' + dateStr + '"');
      var searchUrl = getJiraBaseUrl() + '/rest/api/3/search?jql=' + jql +
        '&fields=summary&maxResults=100&_t=' + Date.now();

      safeFetch(searchUrl, {
        cache: 'no-store',
        headers: {
          'Authorization': getJiraAuth(),
          'Content-Type': 'application/json',
          'Cache-Control': 'no-cache, no-store, must-revalidate'
        }
      }).then(function (r) {
        if (!r.ok) {
          console.warn('AutoLog: JQL search returned HTTP', r.status, '— trying fallback');
          // FALLBACK: Use assignee-based search
          return r.text().then(function (body) {
            console.warn('AutoLog: JQL error body:', body);
            return null;
          });
        }
        return r.json();
      }).then(function (searchData) {
        if (!searchData || !searchData.issues) {
          // JQL failed — try fallback method
          console.log('AutoLog: Using fallback sync (assigned issues)');
          fetchLoggedMinutesFallback(dateStr, accountId, cb);
          return;
        }

        if (searchData.issues.length === 0) {
          cb(0);
          return;
        }

        var totalSec = 0;
        var done = 0;
        var total = searchData.issues.length;

        searchData.issues.forEach(function (issue) {
          fetchIssueWorklogs(issue.key, accountId, dateStr, function (seconds) {
            totalSec += seconds;
            done++;
            if (done === total) {
              cb(Math.round(totalSec / 60));
            }
          });
        });
      }).catch(function (err) {
        console.error('AutoLog: Search error:', err.message, '— trying fallback');
        fetchLoggedMinutesFallback(dateStr, accountId, cb);
      });
    });
  }

  // FALLBACK: Search by assignee and check worklogs manually
  function fetchLoggedMinutesFallback(dateStr, accountId, cb) {
    var jql = encodeURIComponent('assignee=currentUser() AND updated >= "' + dateStr + '" ORDER BY updated DESC');
    var searchUrl = getJiraBaseUrl() + '/rest/api/3/search?jql=' + jql +
      '&fields=summary&maxResults=50&_t=' + Date.now();

    safeFetch(searchUrl, {
      cache: 'no-store',
      headers: {
        'Authorization': getJiraAuth(),
        'Content-Type': 'application/json'
      }
    }).then(function (r) {
      if (!r.ok) {
        console.error('AutoLog: Fallback search also failed HTTP', r.status);
        cb(null, 'Jira API returned ' + r.status + '. Check credentials.');
        return;
      }
      return r.json();
    }).then(function (searchData) {
      if (!searchData || !searchData.issues) {
        cb(null, 'Could not fetch issues from Jira.');
        return;
      }

      if (searchData.issues.length === 0) {
        cb(0);
        return;
      }

      var totalSec = 0;
      var done = 0;
      var total = searchData.issues.length;

      searchData.issues.forEach(function (issue) {
        fetchIssueWorklogs(issue.key, accountId, dateStr, function (seconds) {
          totalSec += seconds;
          done++;
          if (done === total) {
            cb(Math.round(totalSec / 60));
          }
        });
      });
    }).catch(function (err) {
      console.error('AutoLog: Fallback error:', err.message);
      cb(null, 'Network error: ' + err.message);
    });
  }

  function fetchIssueWorklogs(issueKey, accountId, dateStr, cb) {
    var totalSec = 0;
    var startAt = 0;
    var pageSize = 1000;

    function fetchPage() {
      var url = getJiraBaseUrl() + '/rest/api/3/issue/' + issueKey +
        '/worklog?startAt=' + startAt + '&maxResults=' + pageSize + '&_t=' + Date.now();

      safeFetch(url, {
        cache: 'no-store',
        headers: {
          'Authorization': getJiraAuth(),
          'Content-Type': 'application/json'
        }
      }).then(function (r) {
        return r.ok ? r.json() : { worklogs: [], total: 0 };
      }).then(function (wlData) {
        var worklogs = wlData.worklogs || [];
        worklogs.forEach(function (wl) {
          if (wl.author && wl.author.accountId === accountId &&
            wl.started && wl.started.substring(0, 10) === dateStr) {
            totalSec += (wl.timeSpentSeconds || 0);
          }
        });
        startAt += worklogs.length;
        if (startAt < (wlData.total || 0) && worklogs.length > 0) {
          fetchPage();
        } else {
          cb(totalSec);
        }
      }).catch(function () { cb(totalSec); });
    }

    fetchPage();
  }

  // ===== SYNC UI — Now shows specific error =====
  function syncAndUpdateTracker(isManualClick) {
    if (isSyncing) {
      if (isManualClick) showToast('Sync already in progress...', 'info');
      return;
    }

    isSyncing = true;
    var syncBtn = document.getElementById('sync-btn');
    var loading = document.getElementById('tracker-loading');
    if (syncBtn) syncBtn.classList.add('syncing');
    if (loading) loading.style.display = 'flex';

    var today = getTodayDate();
    var targetMin = (settings.dailyTarget || 8) * 60;
    var targetOn = settings.enableDailyTarget !== false;

    var targetText = document.getElementById('tracker-target');
    if (targetText) targetText.textContent = (settings.dailyTarget || 8) + 'h';

    fetchJiraLoggedMinutes(today, function (minutes, errorMsg) {
      isSyncing = false;
      if (syncBtn) syncBtn.classList.remove('syncing');
      if (loading) loading.style.display = 'none';

      var sk = 'autolog_daily_' + today;

      if (minutes !== null) {
        var so = {};
        so[sk] = minutes;
        chrome.storage.local.set(so);
        updateTrackerUI(minutes, targetMin, targetOn, today);
        if (isManualClick) showToast('✅ Live sync complete.', 'success');
      } else {
        chrome.storage.local.get(sk, function (d) {
          updateTrackerUI(d[sk] || 0, targetMin, targetOn, today);
          if (isManualClick) {
            var msg = errorMsg ? 'Sync failed: ' + errorMsg : 'Live sync failed. Showing local data.';
            showToast(msg, 'warning');
          }
        });
      }
    });
  }

  function updateTrackerUI(minutes, targetMin, targetOn, today) {
    var loggedEl = document.getElementById('tracker-logged');
    if (loggedEl) loggedEl.textContent = formatMinutes(minutes);

    var rem = Math.max(0, targetMin - minutes);
    var remEl = document.getElementById('tracker-remaining');
    if (remEl) remEl.textContent = formatMinutes(rem) + ' remaining';

    var pct = targetOn ? Math.min(100, Math.round((minutes / targetMin) * 100)) : 0;
    var bar = document.getElementById('progress-bar');
    if (bar) {
      bar.style.width = pct + '%';
      bar.className = 'progress-bar';
      if (pct >= 100) bar.classList.add('complete');
      else if (pct >= 50) bar.classList.add('warning');
      else if (pct > 0) bar.classList.add('danger');
    }

    if (pct >= 100) {
      var ck = 'autolog_confetti_' + today;
      chrome.storage.local.get(ck, function (d) {
        if (!d[ck]) {
          triggerConfetti();
          var s = {};
          s[ck] = true;
          chrome.storage.local.set(s);
          try { chrome.runtime.sendMessage({ action: 'targetReached', minutes: minutes }); }
          catch (e) {}
        }
      });
    }
  }

  function loadWeeklyView() {
    var today = new Date();
    var todayStr = getTodayDate();
    var targetMin = (settings.dailyTarget || 8) * 60;
    var workDays = settings.workDays || [1, 2, 3, 4, 5];
    var dow = today.getDay();
    var monOff = dow === 0 ? -6 : 1 - dow;
    var mon = new Date(today);
    mon.setDate(today.getDate() + monOff);

    var dayEls = document.querySelectorAll('.week-day');
    var keys = [];
    var dayDates = [];

    for (var i = 0; i < 7; i++) {
      var d = new Date(mon);
      d.setDate(mon.getDate() + i);
      var ds = fmtISO(d);
      keys.push('autolog_daily_' + ds);
      dayDates.push({ dateStr: ds, dayNum: d.getDay(), el: dayEls[i] });
    }

    chrome.storage.local.get(keys, function (data) {
      dayDates.forEach(function (dd) {
        if (!dd.el) return;
        var mins = data['autolog_daily_' + dd.dateStr] || 0;
        var isWork = workDays.indexOf(dd.dayNum) !== -1;
        var isToday = dd.dateStr === todayStr;
        var isFuture = dd.dateStr > todayStr;

        dd.el.className = 'week-day';
        if (isToday) dd.el.classList.add('today');
        if (isFuture) dd.el.classList.add('future');
        else if (mins >= targetMin) dd.el.classList.add('complete');
        else if (mins > 0) dd.el.classList.add('partial');
        else if (isWork) dd.el.classList.add('empty');
        else dd.el.classList.add('future');
      });
    });
  }

  // ====================================================
  // AI ENHANCE
  // ====================================================
    // ====================================================
  // AI ENHANCE — Now updates textarea too
  // ====================================================
    function aiEnhance() {
    var key = (settings.aiKey || settings.geminiKey || settings.openaiKey || '').trim();
    if (!key) { showToast('Add an AI API Key in Settings.', 'warning'); return; }
    if (extractedEntries.length === 0) { showToast('Extract entries first.', 'info'); return; }

    var btn = document.getElementById('ai-enhance-btn');
    if (btn.disabled) return;
    btn.disabled = true;
    btn.textContent = '⏳ Polishing...';

    var toEnhance = [];
    extractedEntries.forEach(function (e, idx) {
      if (e.desc && e.desc.trim().length > 0 && !e.aiDone) toEnhance.push({ idx: idx, desc: e.desc });
    });

    if (toEnhance.length === 0) {
      btn.disabled = false;
      btn.textContent = '✨ AI Polish';
      showToast('No descriptions to enhance.', 'info');
      return;
    }

    var done = 0, failed = 0, lastError = '';

    // =====================================================
    // FIXED PROMPT — preserves context, doesn't truncate
    // =====================================================
    var systemPrompt = [
    'You are a Jira worklog rewriting assistant.',
    '',
    'STRICT RULES:',
    '- DO NOT remove any information',
    '- DO NOT shorten the sentence',
    '- EXPAND slightly to sound professional',
    '- ALWAYS return a complete sentence',
    '- NEVER explain what you did',
    '- NEVER say "corrected" or "fixed spelling"',
    '- DO NOT cut words',
    '',
    'STYLE:',
    '- Use past tense',
    '- Be specific and clear',
    '',
    'EXAMPLES:',
    'Input: fixed login bug',
    'Output: Resolved login issue by identifying and fixing the root cause.',
    '',
    'Input: testing',
    'Output: Performed testing to validate functionality and ensure expected behavior.',
    '',
    'Input: system',
    'Output: Worked on system-level changes and improvements.',
    '',
    'Now rewrite the following:'
  ].join('\n');

    function processNext(i) {
      if (i >= toEnhance.length) {
        btn.disabled = false;
        btn.textContent = '✨ AI Polish';
        renderExtractPreview();
        updateTextareaFromEntries();

        if (failed === toEnhance.length) showToast('AI Failed: ' + lastError, 'error');
        else if (failed > 0) showToast('Some failed, others polished!', 'warning');
        else showToast('Descriptions polished!', 'success');
        return;
      }

      var item = toEnhance[i];
      var endpoint, method, headers, body;

      if (key.startsWith('AIza')) {
        // ===== GEMINI — FIXED =====
        endpoint = 'https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent?key=' + key;
        method = 'POST';
        headers = { 'Content-Type': 'application/json' };
        body = JSON.stringify({
          contents: [{
            parts: [{ text: systemPrompt + '\n\n' + item.desc }]
          }],
          generationConfig: {
            temperature: 0.2,
            maxOutputTokens: 256,
            topP: 0.8
          }
        });
      } else if (key.startsWith('gsk_')) {
        // ===== GROQ — FIXED =====
        endpoint = 'https://api.groq.com/openai/v1/chat/completions';
        method = 'POST';
        headers = { 'Authorization': 'Bearer ' + key, 'Content-Type': 'application/json' };
        body = JSON.stringify({
          model: 'llama3-8b-8192',
          messages: [
            { role: 'system', content: systemPrompt },
            { role: 'user', content: item.desc }
          ],
          temperature: 0.2,
          max_tokens: 256
        });
      } else {
        // ===== OPENAI — FIXED =====
        endpoint = 'https://api.openai.com/v1/chat/completions';
        method = 'POST';
        headers = { 'Authorization': 'Bearer ' + key, 'Content-Type': 'application/json' };
        body = JSON.stringify({
          model: 'gpt-3.5-turbo',
          messages: [
            { role: 'system', content: systemPrompt },
            { role: 'user', content: item.desc }
          ],
          temperature: 0.2,
          max_tokens: 256
        });
      }

      safeFetch(endpoint, { method: method, headers: headers, body: body }, 20000)
        .then(function (r) {
          if (!r.ok) throw new Error('HTTP ' + r.status);
          return r.json();
        }).then(function (data) {
          var cleanText = '';
          if (data.error) throw new Error(data.error.message || 'API Error');
          else if (key.startsWith('AIza') && data.candidates && data.candidates[0])
            cleanText = data.candidates[0].content.parts[0].text;
          else if (data.choices && data.choices[0] && data.choices[0].message)
            cleanText = data.choices[0].message.content;
          else throw new Error('Invalid response');

          // Clean up AI response
          cleanText = cleanText.trim()
            .replace(/^["']|["']$/g, '')        // Remove wrapping quotes
            .replace(/^polished:?\s*/i, '')     // Remove "Polished:" prefix
            .replace(/^output:?\s*/i, '')       // Remove "Output:" prefix
            .replace(/^description:?\s*/i, '')  // Remove "Description:" prefix
            .replace(/^\*+|\*+$/g, '')          // Remove markdown bold
            .replace(/^-\s+/, '')               // Remove leading dash
            .trim();

          // Safety: if AI returned something way too short, keep original
          if (cleanText.length < item.desc.length * 0.4 && item.desc.length > 20) {
            console.warn('AutoLog: AI response too short, keeping original for index', item.idx);
            // Keep original — don't update
          } else if (item.idx < extractedEntries.length) {
            extractedEntries[item.idx].desc = cleanText;
            extractedEntries[item.idx].aiDone = true;
          }

          done++;
          processNext(i + 1);
        }).catch(function (err) {
          failed++; done++;
          lastError = err.message;
          processNext(i + 1);
        });
    }

    processNext(0);
  }

  // ===== NEW: Rebuild textarea from polished entries =====
  function updateTextareaFromEntries() {
    if (extractedEntries.length === 0) return;

    var textarea = document.getElementById('extract-textarea');
    if (!textarea) return;

    var lines = [];
    var currentDate = null;

    extractedEntries.forEach(function (entry) {
      // Add date header if date changes
      if (entry.date !== currentDate) {
        currentDate = entry.date;
        var today = getTodayDate();
        
        if (entry.date === today) {
          // Don't add date header for today (implied)
        } else {
          var d = new Date(entry.date + 'T00:00:00');
          if (!isNaN(d.getTime())) {
            var dateLabel = d.toLocaleDateString('en-US', {
              weekday: 'short', month: 'short', day: 'numeric'
            });
            lines.push('');
            lines.push('--- ' + dateLabel + ' (' + entry.date + ') ---');
          }
        }
      }

      // Build the entry line
      var line = entry.issue + '  ' + entry.time + '  ' + entry.desc;
      lines.push(line);
    });

    // Remove leading blank line if present
    while (lines.length > 0 && lines[0].trim() === '') {
      lines.shift();
    }

    textarea.value = lines.join('\n');

    // Visual flash to draw attention to the update
    textarea.classList.add('textarea-flash');
    setTimeout(function () {
      textarea.classList.remove('textarea-flash');
    }, 1500);
  }

  // ====================================================
  // PARSER
  // ====================================================
  function smartExtract(text) {
  // ====================================================
  // 🔥 STEP 1: Normalize text (handles multi-line + single-line)
  // ====================================================
  text = text.replace(/\r/g, '');

  // ====================================================
  // 🔥 STEP 2: Split by Jira issue keys (VERY IMPORTANT)
  // This fixes: "PPTS-1 ... PPTS-2 ..." in one line
  // ====================================================
  var parts = text.split(/(?=\b[A-Z]{2,}-\d+\b)/gi);

  var entries = [];
  var defaultDate = calSelectedDate || getTodayDate();
  var currentContextDate = null;

  parts.forEach(function (rawLine) {
  var line = rawLine.trim();
  if (!line) return;

  // 🔥 ADD THIS BLOCK HERE
  var matches = line.match(/([A-Z][A-Z0-9]+-\d+)/gi);
  if (matches && matches.length > 1) {
    line = line.split(matches[1])[0].trim();
  }

  var dateHeader = parseDateFromLine(line);
  if (dateHeader && !extractIssueKey(line)) {
    currentContextDate = dateHeader;
    return;
  }

  var issueKey = extractIssueKey(line);
  if (!issueKey) return;

  var timeResult = extractTime(line);
  var timeStr = timeResult.time || '1h';
  var lineWithoutTime = timeResult.remaining;

  var lineDate = parseDateFromLine(line);
  var entryDate = lineDate || currentContextDate || defaultDate;
  if (lineDate) currentContextDate = lineDate;

  var desc = extractDescription(lineWithoutTime, issueKey);

  entries.push({
    issue: issueKey,
    time: timeStr,
    desc: desc,
    date: entryDate,
    status: '',
    aiDone: false
  });
});

  return entries;
}

  function extractIssueKey(line) {
  var m = line.match(/\b([A-Z]{2,}-\d+)\b/i);
  return m ? m[1].toUpperCase() : null;
}

  function extractTime(line) {
    var remaining = line;
    var time = '';

    var p1 = line.match(/\(([\d.]+\s*h(?:\s*\d+\s*m)?)\)/i);
    if (!p1) p1 = line.match(/\((\d+\s*m(?:in)?)\)/i);
    if (p1) { time = p1[1].trim(); remaining = remaining.replace(p1[0], ' '); return { time: time, remaining: remaining }; }

    var p2 = line.match(/\b([\d.]+)\s*h\s*(\d+)\s*m(?:in)?\b/i);
    if (p2) { time = p2[1] + 'h ' + p2[2] + 'm'; remaining = remaining.replace(p2[0], ' '); return { time: time, remaining: remaining }; }

    var p3 = line.match(/\b([\d.]+)\s*h(?:ou?rs?)?\b/i);
    if (p3) {
      var hrs = parseFloat(p3[1]);
      if (hrs % 1 !== 0) {
        var totalM = Math.round(hrs * 60);
        var hP = Math.floor(totalM / 60), mP = totalM % 60;
        time = hP > 0 ? hP + 'h' + (mP > 0 ? ' ' + mP + 'm' : '') : mP + 'm';
      } else { time = p3[1] + 'h'; }
      remaining = remaining.replace(p3[0], ' ');
      return { time: time, remaining: remaining };
    }

    var p4 = line.match(/\b(\d+)\s*(?:min(?:ute)?s?)\b/i);
    if (p4) { time = p4[1] + 'm'; remaining = remaining.replace(p4[0], ' '); return { time: time, remaining: remaining }; }

    var p5 = line.match(/\b(\d+)\s*m\b/i);
    if (p5) {
        time = p5[1] + 'm';
        remaining = remaining.replace(p5[0], ' ');
        return { time: time, remaining: remaining };
    }

    var vagueMap = { 'half day':'4h', 'full day':'8h', 'couple hours':'2h', 'few hours':'3h', 'quick':'30m', 'all day':'8h' };
    var lineLower = line.toLowerCase();
    for (var phrase in vagueMap) {
      if (vagueMap.hasOwnProperty(phrase) && lineLower.indexOf(phrase) !== -1) {
        time = vagueMap[phrase];
        remaining = remaining.replace(new RegExp(phrase, 'i'), ' ');
        return { time: time, remaining: remaining };
      }
    }

    return { time: '1h', remaining: remaining };
  }

  function parseDateFromLine(line) {
    var today = new Date();
    var todayStr = getTodayDate();
    var lineLower = line.toLowerCase().trim();

    if (/^today[\s:,\-]|^today$/i.test(lineLower)) return todayStr;
    if (/^yesterday[\s:,\-]|^yesterday$/i.test(lineLower)) {
      var y = new Date(today); y.setDate(y.getDate() - 1); return fmtISO(y);
    }

    var isoM = line.match(/\b(\d{4}-\d{2}-\d{2})\b/);
    if (isoM) return isoM[1];

    var slashM = line.match(/\b(\d{1,2})\/(\d{1,2})\/(\d{4})\b/);
    if (slashM) return slashM[3] + '-' + slashM[1].padStart(2, '0') + '-' + slashM[2].padStart(2, '0');

    var dayNames = ['sunday','monday','tuesday','wednesday','thursday','friday','saturday'];
    for (var i = 0; i < dayNames.length; i++) {
      if (new RegExp('^' + dayNames[i] + '\\s*[:\\-,]', 'i').test(lineLower)) {
        var d = new Date(today);
        var diff = d.getDay() - i;
        if (diff <= 0) diff += 7;
        d.setDate(d.getDate() - diff);
        return fmtISO(d);
      }
    }

    var shortDays = ['sun','mon','tue','wed','thu','fri','sat'];
    for (var j = 0; j < shortDays.length; j++) {
      if (new RegExp('^' + shortDays[j] + '\\s*[:\\-,]', 'i').test(lineLower)) {
        var d2 = new Date(today);
        var diff2 = d2.getDay() - j;
        if (diff2 <= 0) diff2 += 7;
        d2.setDate(d2.getDate() - diff2);
        return fmtISO(d2);
      }
    }

    return null;
  }

  function extractDescription(line, issueKey) {
    var desc = line.replace(/https?:\/\/[^\s]+/gi, '').replace(/browse\//gi, '');
    desc = desc.replace(new RegExp(escapeRegex(issueKey), 'g'), '');
    desc = desc.replace(/^[\s\-:,]+/, '').replace(/[\s\-:,]+$/, '');
    desc = desc.replace(/^(?:worked\s+on|spent\s+(?:on|time\s+on)?|did|completed|finished|working\s+on)\s*/i, '');
    desc = desc.replace(/^(?:for|on|in|at|the|a|an)\s+/i, '');
    desc = desc.replace(/\b(?:today|yesterday)\b:?\s*/gi, '');
    desc = desc.replace(/\s+/g, ' ').trim().replace(/^[\s\-:,]+/, '').trim();
    if (desc.length > 0) desc = desc.charAt(0).toUpperCase() + desc.slice(1);
    return desc || 'Worked on ' + issueKey;
  }

  // ====================================================
  // UI FORMS
  // ====================================================
    // ====================================================
  // UI FORMS (continued)
  // ====================================================
  function renderExtractPreview() {
    var container = document.getElementById('extract-preview');
    var tbody = document.getElementById('extract-preview-body');

    if (extractedEntries.length === 0) {
      container.style.display = 'none';
      return;
    }

    container.style.display = 'block';
    tbody.innerHTML = '';

    extractedEntries.forEach(function (entry, idx) {
      var tr = document.createElement('tr');
      tr.innerHTML =
        '<td><input type="text" class="issue-input" value="' + escHtml(entry.issue) + '" data-idx="' + idx + '" data-field="issue"></td>' +
        '<td><input type="text" class="time-input" value="' + escHtml(entry.time) + '" data-idx="' + idx + '" data-field="time"></td>' +
        '<td><input type="text" value="' + escHtml(entry.desc) + '" data-idx="' + idx + '" data-field="desc"></td>' +
        '<td><input type="date" class="date-input" value="' + entry.date + '" data-idx="' + idx + '" data-field="date"></td>' +
        '<td class="row-status" id="extract-status-' + idx + '">' + (entry.status || '') + '</td>' +
        '<td><button class="row-remove" data-idx="' + idx + '">✕</button></td>';
      tbody.appendChild(tr);
    });

    tbody.querySelectorAll('input').forEach(function (inp) {
      inp.addEventListener('change', function () {
        var i = parseInt(inp.dataset.idx);
        if (i < extractedEntries.length) {
          extractedEntries[i][inp.dataset.field] = inp.value;
        }
      });
    });

    tbody.querySelectorAll('.row-remove').forEach(function (btn) {
      btn.addEventListener('click', function () {
        extractedEntries.splice(parseInt(btn.dataset.idx), 1);
        renderExtractPreview();
        if (extractedEntries.length === 0) {
          container.style.display = 'none';
          var statusEl = document.getElementById('extract-status');
          if (statusEl) statusEl.style.display = 'none';
        }
      });
    });
  }

  function logAllExtracted() {
    if (extractedEntries.length === 0) return;

    var btn = document.getElementById('extract-log-all-btn');
    if (btn.disabled) return;
    btn.disabled = true;
    btn.textContent = '⏳ Logging...';

    var idx = 0;

    function logNext() {
      if (idx >= extractedEntries.length) {
        btn.disabled = false;
        btn.textContent = 'Log All to Jira';

        var s = 0, f = 0;
        extractedEntries.forEach(function (e) {
          if (e.status === 'ok') s++;
          else if (e.status === 'fail') f++;
        });

        if (f === 0) showToast('✅ All ' + s + ' entries logged!', 'success');
        else showToast('Logged ' + s + '/' + (s + f) + '. ' + f + ' failed.', 'warning');

        postLogRefresh();
        return;
      }

      var entry = extractedEntries[idx];
      var minutes = parseTimeToMinutes(entry.time);
      var statusEl = document.getElementById('extract-status-' + idx);

      if (statusEl) {
        statusEl.innerHTML = '<div class="spinner-inline"></div>';
      }

      if (!entry.issue || minutes <= 0) {
        if (statusEl) statusEl.textContent = '⚠️';
        entry.status = 'skip';
        idx++;
        logNext();
        return;
      }

      logSingleEntry(entry.issue, minutes, entry.desc, entry.date).then(function (result) {
        if (statusEl) {
          statusEl.textContent = result.success ? '✅' : '❌';
          if (!result.success && result.error) statusEl.title = result.error;
        }
        entry.status = result.success ? 'ok' : 'fail';
        idx++;
        logNext();
      });
    }

    logNext();
  }

  function logSingleEntry(issueKey, minutes, description, dateStr) {
    return new Promise(function (resolve) {
      safeFetch(getJiraBaseUrl() + '/rest/api/3/issue/' + issueKey + '/worklog', {
        method: 'POST',
        headers: {
          'Authorization': getJiraAuth(),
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
                text: description || 'Worked on this issue.'
              }]
            }]
          },
          started: dateStr + 'T09:00:00.000+0000'
        })
      }).then(function (r) {
        if (r.ok) {
          var sk = 'autolog_daily_' + dateStr;
          chrome.storage.local.get(sk, function (ld) {
            var current = ld[sk] || 0;
            var saveObj = {};
            saveObj[sk] = current + minutes;
            chrome.storage.local.set(saveObj, function () {
              resolve({ success: true });
            });
          });
        } else {
          r.text().then(function (body) {
            var errMsg = 'HTTP ' + r.status;
            try {
              var errJson = JSON.parse(body);
              if (errJson.errorMessages && errJson.errorMessages.length > 0) {
                errMsg = errJson.errorMessages[0];
              } else if (errJson.errors) {
                var keys = Object.keys(errJson.errors);
                if (keys.length > 0) errMsg = errJson.errors[keys[0]];
              }
            } catch (e) {}
            resolve({ success: false, error: errMsg });
          }).catch(function () {
            resolve({ success: false, error: 'HTTP ' + r.status });
          });
        }
      }).catch(function (e) {
        resolve({ success: false, error: e.message });
      });
    });
  }

  function detectCurrentTicket() {
    chrome.tabs.query({ active: true, currentWindow: true }, function (tabs) {
      if (!tabs || !tabs[0]) return;
      var urlString = tabs[0].url || '';
      var m = urlString.match(/\/browse\/([A-Z][A-Z0-9]+-\d+)/) ||
        urlString.match(/selectedIssue=([A-Z][A-Z0-9]+-\d+)/);
      if (m) {
        var qi = document.getElementById('quick-issue');
        if (qi) qi.value = m[1];
        var qd = document.getElementById('quick-detected');
        if (qd) qd.style.display = 'block';
        var qk = document.getElementById('quick-detected-key');
        if (qk) qk.textContent = m[1];
      }
    });
    var qd = document.getElementById('quick-date');
    if (qd) qd.value = getTodayDate();
  }

  function initExtract() {
    var extractBtn = document.getElementById('extract-btn');
    if (extractBtn) {
      extractBtn.onclick = function () {
        var text = document.getElementById('extract-textarea').value;
        if (!text.trim()) { showToast('Paste some work notes first.', 'warning'); return; }

        extractedEntries = smartExtract(text);
        var statusEl = document.getElementById('extract-status');

        if (extractedEntries.length === 0) {
          statusEl.style.display = 'block';
          statusEl.className = 'extract-status-msg warning';
          statusEl.textContent = '⚠️ No Jira issue keys found (format: PROJ-123).';
          document.getElementById('extract-preview').style.display = 'none';
          return;
        }

        statusEl.style.display = 'block';
        statusEl.className = 'extract-status-msg success';
        statusEl.textContent = '✅ Found ' + extractedEntries.length + ' entries.';
        renderExtractPreview();
      };
    }

    var clearBtn = document.getElementById('extract-clear-btn');
    if (clearBtn) {
      clearBtn.onclick = function () {
        document.getElementById('extract-textarea').value = '';
        extractedEntries = [];
        document.getElementById('extract-preview').style.display = 'none';
        var s = document.getElementById('extract-status');
        if (s) s.style.display = 'none';
      };
    }

    var aiBtn = document.getElementById('ai-enhance-btn');
    if (aiBtn) aiBtn.onclick = aiEnhance;

    var logBtn = document.getElementById('extract-log-all-btn');
    if (logBtn) logBtn.onclick = logAllExtracted;
  }

  function initBatch() {
    var globalDateInput = document.getElementById('batch-global-date');
    if (!globalDateInput) return;

    globalDateInput.value = getTodayDate();

    var prevBtn = document.getElementById('batch-date-prev');
    if (prevBtn) {
      prevBtn.onclick = function () {
        var d = new Date(globalDateInput.value + 'T00:00:00');
        d.setDate(d.getDate() - 1);
        globalDateInput.value = fmtISO(d);
        syncBatchGlobalDate();
      };
    }

    var nextBtn = document.getElementById('batch-date-next');
    if (nextBtn) {
      nextBtn.onclick = function () {
        var d = new Date(globalDateInput.value + 'T00:00:00');
        d.setDate(d.getDate() + 1);
        globalDateInput.value = fmtISO(d);
        syncBatchGlobalDate();
      };
    }

    var todayBtn = document.getElementById('batch-date-today');
    if (todayBtn) {
      todayBtn.onclick = function () {
        globalDateInput.value = getTodayDate();
        syncBatchGlobalDate();
      };
    }

    globalDateInput.onchange = function () {
      syncBatchGlobalDate();
      var f = document.querySelector('.batch-desc');
      if (f) f.focus();
    };

    var perRowDates = document.getElementById('batch-per-row-dates');
    if (perRowDates) {
      perRowDates.onchange = function () {
        var show = this.checked;
        document.querySelectorAll('.batch-date').forEach(function (el) {
          el.style.display = show ? 'block' : 'none';
        });
        if (!show) syncBatchGlobalDate();
      };
    }

    for (var i = 0; i < 3; i++) addBatchRow();

    var addBtn = document.getElementById('batch-add-btn');
    if (addBtn) addBtn.onclick = addBatchRow;

    var logBtn = document.getElementById('batch-log-btn');
    if (logBtn) logBtn.onclick = logBatch;
  }

  function syncBatchGlobalDate() {
    var el = document.getElementById('batch-global-date');
    var pr = document.getElementById('batch-per-row-dates');
    if (!el) return;
    if (!pr || !pr.checked) {
      document.querySelectorAll('.batch-date').forEach(function (d) { d.value = el.value; });
    }
  }

  function addBatchRow() {
    var container = document.getElementById('batch-rows');
    var globalEl = document.getElementById('batch-global-date');
    var globalDate = globalEl ? globalEl.value : getTodayDate();
    var prEl = document.getElementById('batch-per-row-dates');
    var perRow = prEl ? prEl.checked : false;

    var row = document.createElement('div');
    row.className = 'batch-row';
    row.innerHTML =
      '<input type="text" class="batch-issue" placeholder="PROJ-123">' +
      '<input type="text" class="batch-time" placeholder="2h 30m">' +
      '<input type="text" class="batch-desc" placeholder="Description...">' +
      '<input type="date" class="batch-date" value="' + globalDate + '" style="display:' + (perRow ? 'block' : 'none') + '">' +
      '<span class="batch-status"></span>' +
      '<button class="batch-remove" title="Remove row">✕</button>';

    row.querySelector('.batch-date').onchange = function () {
      row.querySelector('.batch-desc').focus();
    };
    row.querySelector('.batch-remove').onclick = function () { row.remove(); };

    container.appendChild(row);
  }

  function logBatch() {
    var entries = [];
    var globalEl = document.getElementById('batch-global-date');
    var globalDate = globalEl ? globalEl.value : getTodayDate();
    var prEl = document.getElementById('batch-per-row-dates');
    var perRow = prEl ? prEl.checked : false;

    document.querySelectorAll('.batch-row').forEach(function (row) {
      var issue = row.querySelector('.batch-issue').value.trim().toUpperCase();
      var time = row.querySelector('.batch-time').value.trim();
      var desc = row.querySelector('.batch-desc').value.trim();
      var date = perRow ? row.querySelector('.batch-date').value : globalDate;

      if (issue && time) {
        entries.push({
          issue: issue, time: time, desc: desc,
          date: date || globalDate,
          statusEl: row.querySelector('.batch-status'),
          aiDone: false
        });
      }
    });

    if (entries.length === 0) { showToast('Fill in at least one row.', 'warning'); return; }

    var btn = document.getElementById('batch-log-btn');
    if (btn.disabled) return;
    btn.disabled = true;
    btn.textContent = '⏳ Logging...';

    var idx = 0, successCount = 0, failCount = 0;

    function logNext() {
      if (idx >= entries.length) {
        btn.disabled = false;
        btn.textContent = 'Log All';
        if (failCount === 0) showToast('✅ Batch logged! ' + successCount + ' entries.', 'success');
        else showToast('Logged ' + successCount + '/' + entries.length + '. ' + failCount + ' failed.', 'warning');
        postLogRefresh();
        return;
      }

      var entry = entries[idx];
      var minutes = parseTimeToMinutes(entry.time);

      if (entry.statusEl) entry.statusEl.innerHTML = '<div class="spinner-inline"></div>';

      if (minutes <= 0) {
        if (entry.statusEl) { entry.statusEl.textContent = '⚠️'; entry.statusEl.title = 'Invalid time'; }
        failCount++;
        idx++;
        logNext();
        return;
      }

      logSingleEntry(entry.issue, minutes, entry.desc, entry.date).then(function (result) {
        if (entry.statusEl) {
          entry.statusEl.textContent = result.success ? '✅' : '❌';
          entry.statusEl.title = result.error || '';
        }
        if (result.success) successCount++;
        else failCount++;
        idx++;
        logNext();
      });
    }

    logNext();
  }

  function initQuick() {
    document.querySelectorAll('.shortcut-chip').forEach(function (chip) {
      chip.onclick = function () {
        document.querySelectorAll('.shortcut-chip').forEach(function (c) { c.classList.remove('active'); });
        chip.classList.add('active');
        document.getElementById('quick-time').value = chip.dataset.time;
        document.getElementById('quick-desc').focus();
      };
    });

    var qd = document.getElementById('quick-date');
    if (qd) qd.onchange = function () { document.getElementById('quick-desc').focus(); };

    var logBtn = document.getElementById('quick-log-btn');
    if (logBtn) {
      logBtn.onclick = function () {
        var issue = document.getElementById('quick-issue').value.trim().toUpperCase();
        var time = document.getElementById('quick-time').value.trim();
        var date = document.getElementById('quick-date').value || getTodayDate();
        var desc = document.getElementById('quick-desc').value.trim();

        if (!issue) { showToast('Enter an issue key.', 'warning'); return; }
        if (!time) { showToast('Enter time spent.', 'warning'); return; }

        var minutes = parseTimeToMinutes(time);
        if (minutes <= 0) { showToast('Invalid time format.', 'warning'); return; }

        var btn = document.getElementById('quick-log-btn');
        if (btn.disabled) return;
        btn.disabled = true;
        btn.textContent = '⏳ Logging...';

        logSingleEntry(issue, minutes, desc, date).then(function (result) {
          btn.disabled = false;
          btn.textContent = 'Log to Jira';
          if (result.success) {
            showToast('✅ Logged ' + formatMinutes(minutes) + ' to ' + issue, 'success');
            document.getElementById('quick-time').value = '';
            document.getElementById('quick-desc').value = '';
            document.querySelectorAll('.shortcut-chip').forEach(function (c) { c.classList.remove('active'); });
            postLogRefresh();
          } else {
            showToast('❌ ' + (result.error || 'Failed to log'), 'error');
          }
        });
      };
    }
  }

  function initTemplates() {
    var templateBtn = document.getElementById('template-btn');
    var dropdown = document.getElementById('template-dropdown');

    if (templateBtn && dropdown) {
      templateBtn.addEventListener('click', function (e) {
        e.stopPropagation();
        var isOpen = dropdown.style.display !== 'none';
        dropdown.style.display = isOpen ? 'none' : 'block';
        if (!isOpen) loadTemplateList();
      });

      document.addEventListener('click', function () {
        if (dropdown) dropdown.style.display = 'none';
      });

      dropdown.addEventListener('click', function (e) { e.stopPropagation(); });
    }

    var saveBtn = document.getElementById('template-save-btn');
    if (saveBtn) {
      saveBtn.onclick = function () {
        var nameInput = document.getElementById('template-name-input');
        var name = nameInput ? nameInput.value.trim() : '';
        var textarea = document.getElementById('extract-textarea');
        var content = textarea ? textarea.value : '';
        if (!name || !content) { showToast('Enter name & have text in the box.', 'warning'); return; }

        chrome.storage.local.get('autolog_templates', function (data) {
          var templates = data.autolog_templates || [];
          templates.push({ name: name, content: content });
          chrome.storage.local.set({ autolog_templates: templates }, function () {
            if (nameInput) nameInput.value = '';
            loadTemplateList();
            showToast('Template saved!', 'success');
          });
        });
      };
    }
  }

  function loadTemplateList() {
    chrome.storage.local.get('autolog_templates', function (data) {
      var templates = data.autolog_templates || [];
      var listEl = document.getElementById('template-list');
      if (!listEl) return;

      if (templates.length === 0) {
        listEl.innerHTML = '<div class="template-empty">No templates yet.</div>';
        return;
      }

      listEl.innerHTML = '';
      templates.forEach(function (tpl, idx) {
        var item = document.createElement('div');
        item.className = 'template-item';
        item.innerHTML = '<span class="template-name">' + escHtml(tpl.name) + '</span>' +
          '<button class="template-del" data-tidx="' + idx + '" title="Delete">✕</button>';

        item.querySelector('.template-name').onclick = function () {
          var ta = document.getElementById('extract-textarea');
          if (ta) ta.value = tpl.content;
          var dd = document.getElementById('template-dropdown');
          if (dd) dd.style.display = 'none';
          showToast('Template loaded.', 'info');
        };

        item.querySelector('.template-del').onclick = function (e) {
          e.stopPropagation();
          chrome.storage.local.get('autolog_templates', function (d) {
            var t = d.autolog_templates || [];
            t.splice(idx, 1);
            chrome.storage.local.set({ autolog_templates: t }, function () { loadTemplateList(); });
          });
        };

        listEl.appendChild(item);
      });
    });
  }

  function showToast(message, type) {
    var toast = document.getElementById('toast');
    if (!toast) return;
    toast.textContent = message;
    toast.className = 'toast ' + (type || 'info') + ' show';
    if (toastTimer) clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { toast.classList.remove('show'); }, 4000);
  }

  function triggerConfetti() {
    var container = document.getElementById('main-app');
    if (!container) return;
    var colors = ['#0052CC', '#36B37E', '#FFAB00', '#FF5630', '#6554C0'];
    for (var i = 0; i < 40; i++) {
      var p = document.createElement('div');
      p.className = 'confetti-particle';
      p.style.left = Math.random() * 100 + '%';
      p.style.backgroundColor = colors[Math.floor(Math.random() * colors.length)];
      p.style.animationDelay = Math.random() * 0.5 + 's';
      p.style.animationDuration = (1 + Math.random() * 1.5) + 's';
      container.appendChild(p);
      (function (el) {
        setTimeout(function () { if (el.parentNode) el.parentNode.removeChild(el); }, 3000);
      })(p);
    }
  }

  function postLogRefresh() {
    syncAndUpdateTracker(false);
    loadWeeklyView();
    renderCalendar();
  }

})();