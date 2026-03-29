// ====================================================
// AutoLog v2 — onboarding.js (FIXED — NO INLINE ONCLICK)
// All event handlers bound via addEventListener
// ====================================================

(function () {
  'use strict';

  // ===== STEP NAVIGATION =====
  function goStep(step) {
    // Hide all steps
    document.querySelectorAll('.step').forEach(function (s) {
      s.classList.remove('active');
    });

    // Show target step
    var targetStep = document.getElementById('step-' + step);
    if (targetStep) {
      targetStep.classList.add('active');
    }

    // Update step dots
    document.querySelectorAll('.step-dot').forEach(function (dot) {
      var ds = parseInt(dot.dataset.step);
      dot.classList.remove('active', 'done');
      if (ds === step) {
        dot.classList.add('active');
      } else if (ds < step) {
        dot.classList.add('done');
      }
    });
  }

  // ===== INIT — Bind all buttons =====
  document.addEventListener('DOMContentLoaded', function () {

    // ─── Step 1: "Let's Get Started" button ───
    var startBtn = document.getElementById('ob-start-btn');
    if (startBtn) {
      startBtn.addEventListener('click', function () {
        goStep(2);
      });
    }

    // ─── Step 2: "Back" button ───
    var backBtn = document.getElementById('ob-back-to-1');
    if (backBtn) {
      backBtn.addEventListener('click', function () {
        goStep(1);
      });
    }

    // ─── Step 2: "Test & Connect" button ───
    var testBtn = document.getElementById('ob-test-btn');
    if (testBtn) {
      testBtn.addEventListener('click', function () {
        handleTestConnection();
      });
    }

    // ─── Step 3: "Open AutoLog" button ───
    var finishBtn = document.getElementById('ob-finish-btn');
    if (finishBtn) {
      finishBtn.addEventListener('click', function () {
        window.close();
      });
    }

    // ─── Step 3: "Close this tab" button ───
    var closeBtn = document.getElementById('ob-close-btn');
    if (closeBtn) {
      closeBtn.addEventListener('click', function () {
        window.close();
      });
    }

    // ─── Step dots (clickable) ───
    document.querySelectorAll('.step-dot').forEach(function (dot) {
      dot.addEventListener('click', function () {
        var step = parseInt(dot.dataset.step);
        // Only allow going back, not forward (unless already done)
        if (dot.classList.contains('done') || dot.classList.contains('active')) {
          goStep(step);
        }
      });
    });

  });

  // ===== TEST CONNECTION HANDLER =====
  function handleTestConnection() {
    var domain = sanitizeDomain(document.getElementById('ob-domain').value);
    var email = document.getElementById('ob-email').value.trim();
    var token = document.getElementById('ob-token').value.trim();
    var status = document.getElementById('ob-test-status');
    var btn = document.getElementById('ob-test-btn');

    // Validate fields
    if (!domain || !email || !token) {
      status.textContent = '❌ Please fill in all fields.';
      status.className = 'test-status error';
      return;
    }

    // Whitelist check (before even testing Jira)
    if (typeof LicenseManager !== 'undefined' && LicenseManager.isAllowed) {
      if (!LicenseManager.isAllowed(email)) {
        status.textContent = '❌ This email (' + email + ') is not authorized to use AutoLog. Contact your admin.';
        status.className = 'test-status error';
        return;
      }
    }

    status.textContent = '⏳ Testing connection...';
    status.className = 'test-status';
    btn.disabled = true;

    var baseUrl = 'https://' + domain + '.atlassian.net';
    var auth = 'Basic ' + unicodeBtoa(email + ':' + token);

    fetch(baseUrl + '/rest/api/3/myself', {
      headers: {
        'Authorization': auth,
        'Content-Type': 'application/json'
      }
    }).then(function (r) {
      if (r.ok) return r.json();
      if (r.status === 401) throw new Error('Invalid credentials. Check email & API token.');
      if (r.status === 403) throw new Error('Access denied. Check permissions.');
      if (r.status === 404) throw new Error('Domain not found. Check your Jira domain.');
      throw new Error('HTTP ' + r.status);
    }).then(function (user) {

      // Double-check: verify Jira email is also whitelisted
      if (typeof LicenseManager !== 'undefined' && LicenseManager.isAllowed) {
        var jiraEmail = (user.emailAddress || '').trim().toLowerCase();
        var configEmail = email.trim().toLowerCase();
        if (jiraEmail && jiraEmail !== configEmail && !LicenseManager.isAllowed(jiraEmail)) {
          status.textContent = '❌ Jira account email (' + user.emailAddress + ') is not authorized.';
          status.className = 'test-status error';
          btn.disabled = false;
          return;
        }
      }

      status.textContent = '✅ Connected as ' + (user.displayName || email);
      status.className = 'test-status success';
      btn.disabled = false;

      // Save settings
      var newSettings = {
        jiraDomain: domain,
        jiraEmail: email,
        jiraToken: token,
        enableDailyTarget: true,
        dailyTarget: 8,
        timezone: Intl.DateTimeFormat().resolvedOptions().timeZone,
        workDays: [1, 2, 3, 4, 5],
        workStartTime: '09:00',
        logOffTime: '18:00',
        notifications: {
          endOfDay: true,
          targetReached: true,
          zeroLog: true,
          morningSummary: false,
          streak: false
        },
        leaveDays: []
      };

      chrome.storage.local.set({ autolog_settings: newSettings }, function () {
        chrome.storage.sync.set({
          atlassian_name: user.displayName || '',
          atlassian_email: user.emailAddress || email,
          atlassian_account_id: user.accountId || ''
        });

        // Notify background to reconfigure alarms
        try {
          chrome.runtime.sendMessage({ action: 'settingsUpdated' }, function () {
            if (chrome.runtime.lastError) { /* OK — background may not be ready */ }
          });
        } catch (e) { }

        // Auto-advance to step 3 after short delay
        setTimeout(function () {
          goStep(3);
        }, 1000);
      });

    }).catch(function (err) {
      status.textContent = '❌ ' + err.message;
      status.className = 'test-status error';
      btn.disabled = false;
    });
  }

  // ===== HELPERS =====
  function sanitizeDomain(d) {
    return (d || '').trim()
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

})();