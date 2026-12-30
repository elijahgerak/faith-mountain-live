/* Automatic stream titles: picks the service name from the day, time and church holidays. */
(function () {
  'use strict';
  const DAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];

  function easter(y) {
    const a = y % 19, b = Math.floor(y / 100), c = y % 100, d = Math.floor(b / 4), e = b % 4;
    const f = Math.floor((b + 8) / 25), g = Math.floor((b - f + 1) / 3), h = (19 * a + b - d - g + 15) % 30;
    const i = Math.floor(c / 4), k = c % 4, l = (32 + 2 * e + 2 * i - h - k) % 7, m = Math.floor((a + 11 * h + 22 * l) / 451);
    const month = Math.floor((h + l - 7 * m + 114) / 31);
    const day = ((h + l - 7 * m + 114) % 31) + 1;
    return new Date(y, month - 1, day);
  }
  function nthWeekday(y, month, weekday, n) {
    const first = new Date(y, month, 1);
    return new Date(y, month, 1 + ((weekday - first.getDay() + 7) % 7) + 7 * (n - 1));
  }
  const same = (a, b) => a.getFullYear() === b.getFullYear() && a.getMonth() === b.getMonth() && a.getDate() === b.getDate();
  const addDays = (d, n) => { const x = new Date(d); x.setDate(x.getDate() + n); return x; };

  function holiday(d) {
    const y = d.getFullYear(), m = d.getMonth(), day = d.getDate();
    const e = easter(y);
    if (same(d, e)) return 'Easter Sunday';
    if (same(d, addDays(e, -2))) return 'Good Friday';
    if (same(d, addDays(e, -7))) return 'Palm Sunday';
    if (same(d, addDays(e, 49))) return 'Pentecost Sunday';
    if (m === 11 && day === 24) return 'Christmas Eve';
    if (m === 11 && day === 25) return 'Christmas Day';
    if (m === 11 && day === 31) return "New Year's Eve";
    if (m === 0 && day === 1) return "New Year's Day";
    if (same(d, nthWeekday(y, 4, 0, 2))) return "Mother's Day";
    if (same(d, nthWeekday(y, 5, 0, 3))) return "Father's Day";
    if (same(d, nthWeekday(y, 10, 4, 4))) return 'Thanksgiving';
    return null;
  }

  // Streams usually start a little before the service, so look 20 minutes ahead.
  function serviceName(now) {
    const d = new Date(now.getTime() + 20 * 60000);
    const h = d.getHours() + d.getMinutes() / 60;
    const evening = h >= 14;
    const hol = holiday(d);
    if (hol) {
      if (/Eve$|Good Friday|Thanksgiving/.test(hol)) return `${hol} Service`;
      return evening ? `${hol} Evening Service` : `${hol} Service`;
    }
    const day = DAYS[d.getDay()];
    if (d.getDay() === 0) return evening ? 'Sunday Evening Service' : 'Sunday Morning Service';
    if (h >= 16) return `${day} Night Service`;
    if (h >= 12) return `${day} Afternoon Service`;
    return `${day} Morning Service`;
  }

  function longDate(d) {
    return d.toLocaleDateString('en-US', { month: 'long', day: 'numeric', year: 'numeric' });
  }
  function dayKey(d) { return `${d.getFullYear()}-${d.getMonth() + 1}-${d.getDate()}`; }

  function smartTitle(now, church) {
    const service = serviceName(now);
    const date = longDate(now);
    let t = `${service} | ${date} | ${church}`;
    if (t.length > 100) t = `${service} | ${date}`;
    return { title: t, service, date };
  }

  function description(template, vars) {
    return String(template || '').replace(/\{(\w+)\}/g, (m, k) => (k in vars ? vars[k] : m));
  }

  window.Titles = { smartTitle, serviceName, longDate, dayKey, description, holiday };
})();
