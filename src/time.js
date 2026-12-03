/** ISO string with the local UTC offset, e.g. 2026-12-03T14:05:00+05:30 */
export function localIso(d = new Date()) {
  if (!(d instanceof Date)) d = new Date(d);
  const off = -d.getTimezoneOffset();
  const pad = (n) => String(Math.floor(Math.abs(n))).padStart(2, '0');
  return (
    `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}` +
    `${off >= 0 ? '+' : '-'}${pad(off / 60)}:${pad(off % 60)}`
  );
}
