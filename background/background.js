// ===== DEBUG CONTROL (ADD THIS) =====
var DEBUG = false;

function log() {
  if (DEBUG) console.log.apply(console, ['AutoLog:'].concat(Array.from(arguments)));
}

function warn() {
  if (DEBUG) console.warn.apply(console, ['AutoLog:'].concat(Array.from(arguments)));
}

function err() {
  console.error.apply(console, ['AutoLog:'].concat(Array.from(arguments)));
}

// ====================================================
// AutoLog v2 — background.js (FINAL — SYNC FALLBACK)
// ====================================================

var ALARM_END_OF_DAY = 'autolog-end-of-day';
var ALARM_MORNING_CHECK = 'autolog-morning-check';
var ALARM_PERIODIC_SYNC = 'autolog-periodic-sync';

// ===== ON INSTALL =====
chrome.runtime.onInstalled.addListener(function (details) {
  log('AutoLog v2 installed:', details.reason);
  if (details.reason === 'install') {
    chrome.tabs.create({ url: chrome.runtime.getURL('onboarding/onboarding.html') });
    chrome.storage.sync.get('autolog_trial', function (data) {
      if (!data.autolog_trial) {
        chrome.storage.sync.set({ autolog_trial: { startDate: new Date().toISOString() } });
      }
    });
  }
  setupAllAlarms();
});

chrome.runtime.onStartup.addListener(function () {
  log('AutoLog v2 started.');
  setupAllAlarms();
});

// ===== MESSAGE LISTENER =====
chrome.runtime.onMessage.addListener(function (message, sender, sendResponse) {
  if (message.action === 'settingsUpdated') {
    setupAllAlarms();
    sendResponse({ ok: true });
    return true;
  }
  if (message.action === 'targetReached') {
    handleTargetReached(message.minutes);
    sendResponse({ ok: true });
    return true;
  }
  if (message.action === 'checkStreak') {
    handleStreakCheck(message.streak);
    sendResponse({ ok: true });
    return true;
  }
  return false;
});

// ===== SETUP ALARMS =====
function setupAllAlarms() {
  chrome.alarms.clearAll(function () {
    chrome.storage.local.get('autolog_settings', function (data) {
      var settings = data.autolog_settings || {};
      var notifs = settings.notifications || {
        endOfDay: true, targetReached: true, morningSummary: false, zeroLog: true, streak: false
      };

      if (notifs.endOfDay && settings.logOffTime) {
        setupEndOfDayAlarm(settings.logOffTime);
      }
      if (notifs.zeroLog || notifs.morningSummary) {
        setupMorningAlarm(settings.workStartTime || '09:00');
      }

      chrome.alarms.create(ALARM_PERIODIC_SYNC, {
        delayInMinutes: 30,
        periodInMinutes: 30
      });

      log('AutoLog: Alarms configured.');
    });
  });
}

function setupEndOfDayAlarm(logOffTime) {
  var parts = logOffTime.split(':');
  var remH = parseInt(parts[0], 10) - 1;
  var remM = parseInt(parts[1], 10);
  if (remH < 0) remH = 23;

  var now = new Date();
  var alarm = new Date();
  alarm.setHours(remH, remM, 0, 0);
  if (alarm <= now) alarm.setDate(alarm.getDate() + 1);

  var delayMin = Math.max(1, Math.round((alarm.getTime() - now.getTime()) / 60000));
  chrome.alarms.create(ALARM_END_OF_DAY, { delayInMinutes: delayMin });
  log('AutoLog: EOD alarm in ~' + delayMin + 'm');
}

function setupMorningAlarm(workStartTime) {
  var parts = workStartTime.split(':');
  var checkH = parseInt(parts[0], 10);
  var checkM = parseInt(parts[1], 10) + 15;
  if (checkM >= 60) { checkM -= 60; checkH++; }
  if (checkH >= 24) checkH = 0;

  var now = new Date();
  var alarm = new Date();
  alarm.setHours(checkH, checkM, 0, 0);
  if (alarm <= now) alarm.setDate(alarm.getDate() + 1);

  var delayMin = Math.max(1, Math.round((alarm.getTime() - now.getTime()) / 60000));
  chrome.alarms.create(ALARM_MORNING_CHECK, { delayInMinutes: delayMin });
  log('AutoLog: Morning alarm in ~' + delayMin + 'm');
}

// ===== ALARM HANDLER =====
chrome.alarms.onAlarm.addListener(function (alarm) {
  log('AutoLog alarm:', alarm.name);

  chrome.storage.local.get('autolog_settings', function (data) {
    var settings = data.autolog_settings || {};
    var notifs = settings.notifications || {};

    var today = new Date();
    var dayOfWeek = today.getDay();
    var workDays = settings.workDays || [1, 2, 3, 4, 5];
    var todayStr = fmtDate(today);
    var isWorkDay = workDays.indexOf(dayOfWeek) !== -1;
    var isLeave = settings.leaveDays && settings.leaveDays.indexOf(todayStr) !== -1;

    // END OF DAY
    if (alarm.name === ALARM_END_OF_DAY) {
      // Reschedule for tomorrow
      if (settings.logOffTime) setupEndOfDayAlarm(settings.logOffTime);

      if (!isWorkDay || isLeave || !notifs.endOfDay) return;

      var sk = 'autolog_daily_' + todayStr;
      chrome.storage.local.get(sk, function (logData) {
        var logged = logData[sk] || 0;
        var target = (settings.dailyTarget || 8) * 60;
        var remaining = target - logged;

        if (remaining > 30) {
          safeNotify('autolog-eod-' + todayStr, {
            type: 'basic',
            iconUrl: chrome.runtime.getURL('icons/icon128.png'),
            title: 'AutoLog — Time to Log!',
            message: 'You have ' + fmtMin(remaining) + ' remaining today. Log before signing off!',
            priority: 2
          });
        } else if (remaining > 0) {
          safeNotify('autolog-eod-almost-' + todayStr, {
            type: 'basic',
            iconUrl: chrome.runtime.getURL('icons/icon128.png'),
            title: 'AutoLog — Almost Done!',
            message: 'Just ' + fmtMin(remaining) + ' more to hit your target!',
            priority: 1
          });
        }
      });
    }

    // MORNING CHECK
    if (alarm.name === ALARM_MORNING_CHECK) {
      if (settings.workStartTime) setupMorningAlarm(settings.workStartTime);
      if (!isWorkDay || isLeave) return;

      var yesterday = new Date(today);
      yesterday.setDate(yesterday.getDate() - 1);
      var yesterdayStr = fmtDate(yesterday);
      var wasWork = workDays.indexOf(yesterday.getDay()) !== -1;
      var wasLeave = settings.leaveDays && settings.leaveDays.indexOf(yesterdayStr) !== -1;

      if (wasWork && !wasLeave) {
        var yKey = 'autolog_daily_' + yesterdayStr;
        chrome.storage.local.get(yKey, function (yData) {
          var yLogged = yData[yKey] || 0;
          var target = (settings.dailyTarget || 8) * 60;

          if (notifs.zeroLog && yLogged === 0) {
            safeNotify('autolog-zerolog-' + yesterdayStr, {
              type: 'basic',
              iconUrl: chrome.runtime.getURL('icons/icon128.png'),
              title: 'AutoLog — Missing Timesheet!',
              message: 'You logged 0 hours yesterday (' + fmtDisplay(yesterday) + '). Don\'t forget to backfill!',
              priority: 2
            });
          }

          if (notifs.morningSummary && yLogged > 0) {
            var pct = Math.round((yLogged / target) * 100);
            var emoji = pct >= 100 ? 'Great job!' : pct >= 80 ? 'Almost there!' : 'Needs attention.';
            safeNotify('autolog-morning-' + todayStr, {
              type: 'basic',
              iconUrl: chrome.runtime.getURL('icons/icon128.png'),
              title: 'AutoLog — Yesterday\'s Summary',
              message: 'Logged ' + fmtMin(yLogged) + ' (' + pct + '% of target). ' + emoji,
              priority: 1
            });
          }
        });
      }
    }

    // PERIODIC SYNC
    if (alarm.name === ALARM_PERIODIC_SYNC) {
      if (settings.jiraDomain && settings.jiraEmail && settings.jiraToken) {
        syncTodayFromJira(settings);
      }
    }
  });
});

// ===== TARGET REACHED =====
function handleTargetReached(minutes) {
  chrome.storage.local.get('autolog_settings', function (data) {
    var notifs = (data.autolog_settings || {}).notifications || {};
    if (!notifs.targetReached) return;

    var todayStr = fmtDate(new Date());
    var nk = 'autolog_target_notif_' + todayStr;

    chrome.storage.local.get(nk, function (nd) {
      if (nd[nk]) return;
      var so = {};
      so[nk] = true;
      chrome.storage.local.set(so, function () {
        safeNotify('autolog-target-' + todayStr, {
          type: 'basic',
          iconUrl: chrome.runtime.getURL('icons/icon128.png'),
          title: 'AutoLog — Target Reached! 🎉',
          message: 'You logged ' + fmtMin(minutes) + ' today. Great job!',
          priority: 2
        });
      });
    });
  });
}

// ===== STREAK =====
function handleStreakCheck(streak) {
  chrome.storage.local.get('autolog_settings', function (data) {
    var notifs = (data.autolog_settings || {}).notifications || {};
    if (!notifs.streak) return;

    var milestones = [3, 5, 10, 15, 20, 30, 50, 100];
    if (milestones.indexOf(streak) === -1) return;

    var nk = 'autolog_streak_notif_' + streak;
    chrome.storage.local.get(nk, function (nd) {
      if (nd[nk]) return;
      var so = {};
      so[nk] = true;
      chrome.storage.local.set(so, function () {
        safeNotify('autolog-streak-' + streak, {
          type: 'basic',
          iconUrl: chrome.runtime.getURL('icons/icon128.png'),
          title: 'AutoLog — ' + streak + ' Day Streak! 🔥',
          message: 'Consistent logging for ' + streak + ' days!',
          priority: 1
        });
      });
    });
  });
}

// ===== NOTIFICATION CLICK =====
chrome.notifications.onClicked.addListener(function (id) {
  if (id.indexOf('autolog-') === 0) {
    chrome.storage.local.get('autolog_settings', function (data) {
      var s = data.autolog_settings || {};
      if (s.jiraDomain) {
        chrome.tabs.create({ url: 'https://' + sanitizeDomain(s.jiraDomain) + '.atlassian.net' });
      }
    });
    chrome.notifications.clear(id);
  }
});

function safeNotify(id, options) {
  try {
    chrome.notifications.create(id, options, function () {
      if (chrome.runtime.lastError) {
        warn('AutoLog notif error:', chrome.runtime.lastError.message);
      }
    });
  } catch (e) {
    warn('AutoLog: Could not create notification:', e);
  }
}

// ===== JIRA SYNC (with fallback matching popup) =====
function syncTodayFromJira(settings) {
  var todayStr = fmtDate(new Date());
  var domain = sanitizeDomain(settings.jiraDomain);
  var auth = 'Basic ' + unicodeBtoa(settings.jiraEmail + ':' + settings.jiraToken);
  var baseUrl = 'https://' + domain + '.atlassian.net';

  fetch(baseUrl + '/rest/api/3/myself', {
    headers: { 'Authorization': auth, 'Content-Type': 'application/json' }
  })
    .then(function (r) { return r.ok ? r.json() : null; })
    .then(function (me) {
      if (!me || !me.accountId) return null;
      var accountId = me.accountId;

      // Try worklogDate JQL first
      var jql = encodeURIComponent('worklogAuthor=currentUser() AND worklogDate="' + todayStr + '"');
      return fetch(baseUrl + '/rest/api/3/search?jql=' + jql + '&fields=summary&maxResults=100', {
        headers: { 'Authorization': auth, 'Content-Type': 'application/json' }
      })
        .then(function (r) {
          if (!r.ok) {
            warn('AutoLog bg: JQL returned ' + r.status + ', using fallback');
            return fetchFallbackBg(baseUrl, auth, todayStr, accountId, settings);
          }
          return r.json().then(function (data) {
            return { searchData: data, accountId: accountId };
          });
        })
        .then(function (result) {
          if (!result || result.saved) return; // Fallback already saved
          processSearchResult(baseUrl, auth, result, todayStr, settings);
        });
    })
    .catch(function (e) { err('AutoLog sync error:', e); });
}

// Fallback: search by assignee
function fetchFallbackBg(baseUrl, auth, todayStr, accountId, settings) {
  var jql = encodeURIComponent('assignee=currentUser() AND updated>="' + todayStr + '" ORDER BY updated DESC');
  return fetch(baseUrl + '/rest/api/3/search?jql=' + jql + '&fields=summary&maxResults=50', {
    headers: { 'Authorization': auth, 'Content-Type': 'application/json' }
  })
    .then(function (r) { return r.ok ? r.json() : null; })
    .then(function (data) {
      if (!data || !data.issues) return { saved: true };
      return { searchData: data, accountId: accountId };
    })
    .then(function (result) {
      if (!result || result.saved) return { saved: true };
      processSearchResult(baseUrl, auth, result, todayStr, settings);
      return { saved: true };
    })
    .catch(function (e) {
      err('AutoLog bg fallback error:', e);
      return { saved: true };
    });
}

function processSearchResult(baseUrl, auth, result, todayStr, settings) {
  var issues = result.searchData.issues || [];
  var accountId = result.accountId;

  if (issues.length === 0) {
    saveSyncResult(todayStr, 0, settings);
    return;
  }

  var totalSeconds = 0;
  var completed = 0;

  issues.forEach(function (issue) {
    fetchAllWorklogsBg(baseUrl, auth, issue.key, accountId, todayStr, function (seconds) {
      totalSeconds += seconds;
      completed++;
      if (completed === issues.length) {
        saveSyncResult(todayStr, totalSeconds, settings);
      }
    });
  });
}

function fetchAllWorklogsBg(baseUrl, auth, issueKey, accountId, todayStr, cb) {
  var totalSec = 0;
  var startAt = 0;

  function page() {
    fetch(baseUrl + '/rest/api/3/issue/' + issueKey + '/worklog?startAt=' + startAt + '&maxResults=1000', {
      headers: { 'Authorization': auth, 'Content-Type': 'application/json' }
    })
      .then(function (r) { return r.ok ? r.json() : { worklogs: [], total: 0 }; })
      .then(function (data) {
        var wls = data.worklogs || [];
        for (var i = 0; i < wls.length; i++) {
          if (wls[i].author && wls[i].author.accountId === accountId &&
            wls[i].started && wls[i].started.substring(0, 10) === todayStr) {
            totalSec += (wls[i].timeSpentSeconds || 0);
          }
        }
        startAt += wls.length;
        if (startAt < (data.total || 0) && wls.length > 0) page();
        else cb(totalSec);
      })
      .catch(function () { cb(totalSec); });
  }

  page();
}

function saveSyncResult(todayStr, totalSeconds, settings) {
  var mins = Math.round(totalSeconds / 60);
  var sk = 'autolog_daily_' + todayStr;
  var so = {};
  so[sk] = mins;
  chrome.storage.local.set(so);

  if (mins >= (settings.dailyTarget || 8) * 60) {
    handleTargetReached(mins);
  }

  log('AutoLog sync: ' + mins + 'm today.');
}

// ===== HELPERS =====
function sanitizeDomain(d) {
  return (d || '').trim().replace(/^https?:\/\//i, '')
    .replace(/\.atlassian\.net\/?$/i, '').replace(/\/+$/, '').trim();
}

function unicodeBtoa(str) {
  try { return btoa(unescape(encodeURIComponent(str))); }
  catch (e) { return btoa(str); }
}

function fmtDate(d) {
  return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
}

function fmtDisplay(d) {
  return d.toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric' });
}

function fmtMin(m) {
  if (m <= 0) return '0m';
  var h = Math.floor(m / 60), r = m % 60;
  if (h === 0) return r + 'm';
  if (r === 0) return h + 'h';
  return h + 'h ' + r + 'm';
}