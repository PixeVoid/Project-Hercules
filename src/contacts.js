// Contact numbers. A PWA cannot read the phone's address book silently; the user either picks a contact
// with the system picker (Chrome on Android) or types a number once, and we remember it on the device.
import { db } from './db.js';

export const normName = (n) => String(n || '').toLowerCase().replace(/[^\p{L}\p{N}\s]/gu, ' ').replace(/\s+/g, ' ').trim();
export const looksLikeNumber = (s) => String(s || '').replace(/\D/g, '').length >= 7 && /^[\d\s()+.-]+$/.test(String(s).trim());

export const defaultCountryCode = () => localStorage.getItem('ttd-cc') || '91';
export const setDefaultCountryCode = (cc) => localStorage.setItem('ttd-cc', String(cc).replace(/\D/g, '') || '91');

/** International digits without "+", as wa.me wants: "98765 43210" -> "919876543210". */
export function normalizePhone(raw, cc = defaultCountryCode()) {
  let s = String(raw || '').trim();
  const plus = s.startsWith('+');
  let d = s.replace(/\D/g, '');
  if (!d) return '';
  if (plus) return d;
  if (d.startsWith('00')) return d.slice(2);
  d = d.replace(/^0+/, '');
  if (d.length === 10) return cc + d;
  return d;
}

export async function findContact(name) {
  if (looksLikeNumber(name)) return { name, phone: normalizePhone(name) };
  const key = normName(name);
  if (!key) return null;
  const all = await db.contacts.toArray();
  const exact = all.find((c) => c.key === key);
  if (exact) return exact;
  const tokens = key.split(' ');
  // "siddhant" finds "siddhant sawan" and the other way round, but only when unambiguous
  const hits = all.filter((c) => {
    const ct = c.key.split(' ');
    return tokens.every((t) => ct.includes(t)) || ct.every((t) => tokens.includes(t));
  });
  return hits.length === 1 ? hits[0] : null;
}

export async function saveContact(name, phone) {
  const key = normName(name);
  const p = normalizePhone(phone);
  if (!key || p.length < 7) throw new Error('Enter a full phone number.');
  const existing = await db.contacts.where('key').equals(key).first();
  if (existing) await db.contacts.update(existing.id, { phone: p, name });
  else await db.contacts.add({ key, name, phone: p });
  return p;
}

export const canPickContact = () => 'contacts' in navigator && 'ContactsManager' in window;

/** Android Chrome's contact picker. Must be called from a tap. Returns { name, phone } or null. */
export async function pickContact() {
  const [c] = await navigator.contacts.select(['name', 'tel'], { multiple: false });
  if (!c || !c.tel?.length) return null;
  return { name: c.name?.[0] || '', phone: normalizePhone(c.tel[0]) };
}
