// ====================================================
// AutoLog v2 — options.js (FINAL CORRECTED)
// ====================================================

(function () {
  'use strict';

  var settings = {};

  document.addEventListener('DOMContentLoaded', function () {
    populateTimezones();
    loadSettings();
    bindEvents();
  });

  function populateTimezones() {
    var select = document.getElementById('opt-timezone');
    if (!select) return;

    var zones = [
      'America/New_York', 'America/Chicago', 'America/Denver', 'America/Los_Angeles',
      'America/Toronto', 'America/Sao_Paulo', 'Europe/London', 'Europe/Berlin',
      'Europe/Paris', 'Europe/Moscow', 'Asia/Kolkata', 'Asia/Shanghai',
      'Asia/Tokyo', 'Asia/Singapore', 'Asia/Dubai', 'Australia/Sydney',
      'Pacific/Auckland'
    ];

    // Add the user's detected timezone first
    var detected = Intl.DateTimeFormat().resolvedOptions().timeZone;
    if (detected && zones.indexOf(detected) === -1) {
      zones.unshift(detected);
    }

    zones.forEach(function (tz) {
      var opt = document.createElement('option');
      opt.value = tz;
      opt.textContent = tz.replace(/_/g, ' ');
      if (tz === detected) opt.selected = true;
      select.appendChild(opt);
    });
  }

  function loadSettings() {
    chrome.storage.local.get('autolog_settings', function (data) {
      settings = data.autolog_settings || {};

      setVal('opt-domain', sanitizeDomainForDisplay(settings.jiraDomain || ''));
      setVal('opt-email', settings.jiraEmail || '');
      setVal('opt-token', settings.jiraToken || '');
      setChecked('opt-enable-target', settings.enableDailyTarget !== false);
      setVal('opt-daily-target', settings.dailyTarget || 8);
      setVal('opt-timezone', settings.timezone || Intl.DateTimeFormat().resolvedOptions().timeZone);
      setVal('opt-work-start', settings.workStartTime || '09:00');
      setVal('opt-log-off', settings.logOffTime || '18:00');
      setVal('opt-ai-key', settings.aiKey || settings.geminiKey || settings.openaiKey || '');

      // Work days
      var workDays = settings.workDays || [1, 2, 3, 4, 5];
      document.querySelectorAll('.workday-chips input[type="checkbox"]').forEach(function (cb) {
        cb.checked = workDays.indexOf(parseInt(cb.value)) !== -1;
      });

      // Notifications
      var notifs = settings.notifications || {};
      setChecked('opt-notif-eod', notifs.endOfDay !== false);
      setChecked('opt-notif-target', notifs.targetReached !== false);
      setChecked('opt-notif-zero', notifs.zeroLog === true);
      setChecked('opt-notif-morning', notifs.morningSummary === true);
      setChecked('opt-notif-streak', notifs.streak === true);

      // Leave days
      var leaveDays = settings.leaveDays || [];
      setVal('opt-leave-days', leaveDays.join(', '));
    });
  }

  function bindEvents() {
    // Test connection
    document.getElementById('opt-test-btn').onclick = testConnection;

    // Toggle password visibility
    document.getElementById('opt-toggle-token').onclick = function () {
      togglePassword('opt-token', this);
    };
    document.getElementById('opt-toggle-ai').onclick = function () {
      togglePassword('opt-ai-key', this);
    };

    // Save
    document.getElementById('opt-save-btn').onclick = saveSettings;

    // Export
    document.getElementById('opt-export-btn').onclick = exportSettings;

    // Import
    document.getElementById('opt-import-btn').onclick = function () {
      document.getElementById('opt-import-file').click();
    };
    document.getElementById('opt-import-file').onchange = importSettings;

    // Clear cache
    document.getElementById('opt-clear-cache-btn').onclick = clearCache;
  }

  function togglePassword(inputId, btn) {
    var input = document.getElementById(inputId);
    if (!input) return;
    var isPassword = input.type === 'password';
    input.type = isPassword ? 'text' : 'password';
    btn.textContent = isPassword ? 'Hide' : 'Show';
  }

  function testConnection() {
    var domain = sanitizeDomain(getVal('opt-domain'));
    var email = getVal('opt-email');
    var token = getVal('opt-token');
    var status = document.getElementById('opt-test-status');

    if (!domain || !email || !token) {
      status.textContent = '❌ Fill in all connection fields.';
      status.className = 'test-status error';
      return;
    }

    status.textContent = '⏳ Testing...';
    status.className = 'test-status';

    var baseUrl = 'https://' + domain + '.atlassian.net';
    var auth = 'Basic ' + unicodeBtoa(email + ':' + token);

    fetch(baseUrl + '/rest/api/3/myself', {
      headers: {
        'Authorization': auth,
        'Content-Type': 'application/json'
      }
    }).then(function (r) {
      if (r.ok) return r.json();
      throw new Error('HTTP ' + r.status);
    }).then(function (user) {
      status.textContent = '✅ Connected as ' + (user.displayName || user.emailAddress || 'User');
      status.className = 'test-status success';

      chrome.storage.sync.set({
        atlassian_name: user.displayName || '',
        atlassian_email: user.emailAddress || email,
        atlassian_account_id: user.accountId || ''
      });
    }).catch(function (err) {
      status.textContent = '❌ Failed: ' + err.message;
      status.className = 'test-status error';
    });
  }

  function saveSettings() {
    var workDays = [];
    document.querySelectorAll('.workday-chips input[type="checkbox"]').forEach(function (cb) {
      if (cb.checked) workDays.push(parseInt(cb.value));
    });

    var leaveStr = getVal('opt-leave-days');
    var leaveDays = leaveStr.split(',').map(function (s) {
      return s.trim();
    }).filter(function (s) {
      return /^\d{4}-\d{2}-\d{2}$/.test(s);
    });

    var newSettings = {
      jiraDomain: sanitizeDomain(getVal('opt-domain')),
      jiraEmail: getVal('opt-email').trim(),
      jiraToken: getVal('opt-token').trim(),
      enableDailyTarget: getChecked('opt-enable-target'),
      dailyTarget: parseFloat(getVal('opt-daily-target')) || 8,
      timezone: getVal('opt-timezone'),
      workDays: workDays,
      workStartTime: getVal('opt-work-start') || '09:00',
      logOffTime: getVal('opt-log-off') || '18:00',
      aiKey: getVal('opt-ai-key').trim(),
      leaveDays: leaveDays,
      notifications: {
        endOfDay: getChecked('opt-notif-eod'),
        targetReached: getChecked('opt-notif-target'),
        zeroLog: getChecked('opt-notif-zero'),
        morningSummary: getChecked('opt-notif-morning'),
        streak: getChecked('opt-notif-streak')
      }
    };

    chrome.storage.local.set({ autolog_settings: newSettings }, function () {
      var status = document.getElementById('opt-save-status');
      status.textContent = '✅ Settings saved!';
      status.className = 'save-status success';

      // Notify background to reconfigure alarms
      try {
        chrome.runtime.sendMessage({ action: 'settingsUpdated' }, function () {
          if (chrome.runtime.lastError) {
            // Background may not be running, that's OK
          }
        });
      } catch (e) { }

      setTimeout(function () {
        status.textContent = '';
      }, 3000);
    });
  }

  function exportSettings() {
    chrome.storage.local.get('autolog_settings', function (data) {
      var settingsData = data.autolog_settings || {};
      // Remove sensitive data from export
      var exportData = JSON.parse(JSON.stringify(settingsData));
      delete exportData.jiraToken;
      delete exportData.aiKey;

      var blob = new Blob([JSON.stringify(exportData, null, 2)], { type: 'application/json' });
      var url = URL.createObjectURL(blob);
      var a = document.createElement('a');
      a.href = url;
      a.download = 'autolog-settings-' + new Date().toISOString().substring(0, 10) + '.json';
      a.click();
      URL.revokeObjectURL(url);
    });
  }

  function importSettings(e) {
    var file = e.target.files[0];
    if (!file) return;

    var reader = new FileReader();
    reader.onload = function (ev) {
      try {
        var imported = JSON.parse(ev.target.result);
        // Merge with existing (keep tokens)
        chrome.storage.local.get('autolog_settings', function (data) {
          var existing = data.autolog_settings || {};
          var merged = Object.assign({}, existing, imported);
          // Preserve existing sensitive keys
          if (existing.jiraToken) merged.jiraToken = existing.jiraToken;
          if (existing.aiKey) merged.aiKey = existing.aiKey;

          chrome.storage.local.set({ autolog_settings: merged }, function () {
            loadSettings(); // Reload form
            var status = document.getElementById('opt-save-status');
            status.textContent = '✅ Settings imported!';
            status.className = 'save-status success';
            setTimeout(function () { status.textContent = ''; }, 3000);
          });
        });
      } catch (err) {
        var status = document.getElementById('opt-save-status');
        status.textContent = '❌ Invalid file: ' + err.message;
        status.className = 'save-status error';
      }
    };
    reader.readAsText(file);
    e.target.value = ''; // Reset
  }

  function clearCache() {
    if (!confirm('Clear all cached log data? (Settings will be kept.)')) return;

    chrome.storage.local.get(null, function (all) {
      var keysToRemove = [];
      for (var key in all) {
        if (key.startsWith('autolog_daily_') || key.startsWith('autolog_confetti_') ||
          key.startsWith('autolog_target_notif_') || key.startsWith('autolog_streak_notif_') ||
          key === 'autolog_templates') {
          keysToRemove.push(key);
        }
      }

      if (keysToRemove.length === 0) {
        alert('Nothing to clear.');
        return;
      }

      chrome.storage.local.remove(keysToRemove, function () {
        alert('Cleared ' + keysToRemove.length + ' cached items.');
      });
    });
  }

  // ===== HELPERS =====
  function sanitizeDomain(domain) {
    return (domain || '').trim()
      .replace(/^https?:\/\//i, '')
      .replace(/\.atlassian\.net\/?$/i, '')
      .replace(/\/+$/, '')
      .trim();
  }

  function sanitizeDomainForDisplay(domain) {
    return sanitizeDomain(domain);
  }

  function unicodeBtoa(str) {
    try {
      return btoa(unescape(encodeURIComponent(str)));
    } catch (e) {
      return btoa(str);
    }
  }

  function getVal(id) {
    var el = document.getElementById(id);
    return el ? el.value : '';
  }

  function setVal(id, val) {
    var el = document.getElementById(id);
    if (el) el.value = val;
  }

  function getChecked(id) {
    var el = document.getElementById(id);
    return el ? el.checked : false;
  }

  function setChecked(id, val) {
    var el = document.getElementById(id);
    if (el) el.checked = val;
  }

})();