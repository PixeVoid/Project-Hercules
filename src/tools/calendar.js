// Builds an RFC 5545 .ics file for add_calendar_event, plus a Google Calendar
// link as a fallback for phones where .ics downloads don't open a calendar.

const toUtc = (iso) => new Date(iso).toISOString().replace(/[-:]/g, '').replace(/\.\d{3}/, '');
const esc = (s = '') => String(s).replace(/\\/g, '\\\\').replace(/\n/g, '\\n').replace(/([,;])/g, '\\$1');

// Lines longer than 75 octets must be folded.
const fold = (line) => {
  const out = [];
  let rest = line;
  while (rest.length > 74) {
    out.push(rest.slice(0, 74));
    rest = ' ' + rest.slice(74);
  }
  out.push(rest);
  return out.join('\r\n');
};

export function endOf(ev) {
  return ev.end && Date.parse(ev.end) > Date.parse(ev.start) ? ev.end : new Date(Date.parse(ev.start) + 3600000).toISOString();
}

export function buildIcs(ev) {
  const uid = `${Date.now()}-${Math.random().toString(36).slice(2)}@talk-to-do`;
  const lines = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//Talk-to-Do//EN',
    'CALSCALE:GREGORIAN',
    'METHOD:PUBLISH',
    'BEGIN:VEVENT',
    `UID:${uid}`,
    `DTSTAMP:${toUtc(new Date().toISOString())}`,
    `DTSTART:${toUtc(ev.start)}`,
    `DTEND:${toUtc(endOf(ev))}`,
    `SUMMARY:${esc(ev.title)}`,
    ev.location ? `LOCATION:${esc(ev.location)}` : null,
    ev.notes ? `DESCRIPTION:${esc(ev.notes)}` : null,
    'BEGIN:VALARM',
    'TRIGGER:-PT15M',
    'ACTION:DISPLAY',
    `DESCRIPTION:${esc(ev.title)}`,
    'END:VALARM',
    'END:VEVENT',
    'END:VCALENDAR',
  ].filter(Boolean);
  return lines.map(fold).join('\r\n') + '\r\n';
}

export function googleCalendarUrl(ev) {
  const p = new URLSearchParams({
    action: 'TEMPLATE',
    text: ev.title,
    dates: `${toUtc(ev.start)}/${toUtc(endOf(ev))}`,
  });
  if (ev.location) p.set('location', ev.location);
  if (ev.notes) p.set('details', ev.notes);
  return `https://calendar.google.com/calendar/render?${p}`;
}

/** Trigger the .ics download (opens the calendar app on most phones). */
export function downloadIcs(ev) {
  const blob = new Blob([buildIcs(ev)], { type: 'text/calendar;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `${(ev.title || 'event').replace(/[^\w\- ]+/g, '').trim() || 'event'}.ics`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10000);
}
