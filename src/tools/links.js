// Deep links for actions the phone's own apps finish: mail, WhatsApp/SMS, maps.

const isEmail = (s) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(s || '');

export function mailtoUrl({ to, subject, body }) {
  // encodeURIComponent (not URLSearchParams) so spaces become %20, which every mail app reads.
  const q = `subject=${encodeURIComponent(subject || '')}&body=${encodeURIComponent(body || '')}`;
  return `mailto:${isEmail(to) ? encodeURIComponent(to) : ''}?${q}`;
}

export function messageUrl({ channel, to, text }) {
  const phone = (to || '').replace(/[^\d+]/g, '');
  const hasPhone = phone.replace(/\D/g, '').length >= 7;
  if (channel === 'whatsapp') return `https://wa.me/${hasPhone ? phone.replace(/\D/g, '') : ''}?text=${encodeURIComponent(text || '')}`;
  // sms: body separator differs by OS; ?&body= works on both Android and iOS.
  return `sms:${hasPhone ? phone : ''}?&body=${encodeURIComponent(text || '')}`;
}

export const mapsUrl = ({ query }) => `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(query || '')}`;

export function openUrl(url) {
  if (/^https?:/.test(url)) window.open(url, '_blank', 'noopener');
  else window.location.href = url;
}
