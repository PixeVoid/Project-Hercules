import { BellIcon as Bell, CheckCircleIcon as CheckCircle2, BasketIcon as ShoppingBasket, MailIcon as Mail, CalendarIcon as CalendarDays, PencilIcon as Pencil, ChatIcon as MessageCircle, TimerIcon as Timer, PinIcon as MapPin, HelpIcon as CircleHelp, SunIcon as Sun, SuitcaseIcon as Luggage, GiftIcon as Gift, NoteIcon as NotebookPen, PhoneIcon as Phone, AppsIcon as Apps } from './components/Icons.jsx';
import { format, isToday, isTomorrow, differenceInCalendarDays } from 'date-fns';

export function when(iso) {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  const t = format(d, d.getMinutes() ? 'h:mm a' : 'h a');
  if (isToday(d)) return `Today ${t}`;
  if (isTomorrow(d)) return `Tomorrow ${t}`;
  const diff = differenceInCalendarDays(d, new Date());
  if (diff > 0 && diff < 7) return `${format(d, 'EEEE')} ${t}`;
  return `${format(d, 'EEE, d MMM')} ${t}`;
}

export const TOOL_META = {
  create_reminder: { icon: Bell, label: 'Reminder', tint: 'orange' },
  add_task: { icon: CheckCircle2, label: 'Task', tint: 'sage' },
  add_to_list: { icon: ShoppingBasket, label: 'List', tint: 'sand' },
  draft_email: { icon: Mail, label: 'Email draft', tint: 'sky' },
  add_calendar_event: { icon: CalendarDays, label: 'Calendar', tint: 'rose' },
  update_item: { icon: Pencil, label: 'Update', tint: 'sand' },
  send_message: { icon: MessageCircle, label: 'Message', tint: 'sage' },
  set_timer: { icon: Timer, label: 'Timer', tint: 'orange' },
  open_maps: { icon: MapPin, label: 'Maps', tint: 'sky' },
  make_call: { icon: Phone, label: 'Call', tint: 'sage' },
  set_alarm: { icon: Bell, label: 'Alarm', tint: 'orange' },
  open_url: { icon: Apps, label: 'Website', tint: 'sky' },
  open_app: { icon: Apps, label: 'Open app', tint: 'sky' },
  ask_user: { icon: CircleHelp, label: 'Question', tint: 'sand' },
  summarize_day: { icon: Sun, label: 'Your day', tint: 'orange' },
};

// Soft pastel tile colours (bg + icon colour), one family so everything reads as one set.
export const TINT = {
  orange: 'bg-brand-100 text-brand-700 dark:bg-brand-500/20 dark:text-brand-200',
  sage: 'bg-[#e3ebdc] text-[#4f6b45] dark:bg-[#4f6b45]/30 dark:text-[#b9d3ad]',
  sand: 'bg-ink-100 text-ink-600 dark:bg-white/10 dark:text-ink-200',
  sky: 'bg-[#e1e9ee] text-[#4a6a7d] dark:bg-[#4a6a7d]/30 dark:text-[#b4cfde]',
  rose: 'bg-[#f3e1dc] text-[#9a5446] dark:bg-[#9a5446]/30 dark:text-[#f0bfb4]',
};

export const listIcon = (name = '') => (/grocer|food|shop/.test(name) ? ShoppingBasket : /pack|trip|travel/.test(name) ? Luggage : /gift/.test(name) ? Gift : NotebookPen);

/** { icon, title, detail } for showing an action to a human. */
export function describe({ tool, args = {} }) {
  const meta = TOOL_META[tool] || { icon: CircleHelp, label: tool, tint: 'sand' };
  switch (tool) {
    case 'create_reminder':
      return { ...meta, title: args.text, detail: when(args.datetime) };
    case 'add_task':
      return {
        ...meta,
        title: args.title,
        detail: [args.due && `Due ${when(args.due)}`, args.priority && args.priority !== 'medium' && `${args.priority} priority`].filter(Boolean).join(' · '),
      };
    case 'add_to_list':
      return { ...meta, icon: listIcon(args.list_name || ''), title: (args.items || []).join(', '), detail: `→ ${args.list_name} list` };
    case 'draft_email':
      return { ...meta, title: args.subject, detail: `To ${args.to}`, body: args.body };
    case 'add_calendar_event':
      return { ...meta, title: args.title, detail: [when(args.start), args.location].filter(Boolean).join(' · ') };
    case 'update_item': {
      const c = args.changes || {};
      const parts = Object.entries(c).map(([k, v]) => (/(datetime|due|start|end)/.test(k) ? `${k === 'datetime' ? 'time' : k} → ${when(v)}` : `${k} → ${v}`));
      return { ...meta, title: args._name ? `Change “${args._name}”` : `Change ${String(args.item_type).replace('_', ' ')} #${args.item_id}`, detail: parts.join(', ') };
    }
    case 'send_message':
      return { ...meta, title: args.text || `Chat with ${args.to}`, detail: `${args.channel === 'whatsapp' ? 'WhatsApp' : args.channel === 'telegram' ? 'Telegram' : 'SMS'}${args.to ? ` to ${args.to}` : ''}` };
    case 'make_call':
      return { ...meta, title: args.to, detail: 'Phone call' };
    case 'set_alarm':
      return { ...meta, title: args.label || 'Alarm', detail: `${(() => { const [h, mi] = String(args.time).split(':').map(Number); return format(new Date(2000, 0, 1, h, mi), 'h:mm a'); })()}${args.date === 'tomorrow' ? ' · tomorrow' : args.date ? ` · ${args.date}` : ''}` };
    case 'open_url':
      return { ...meta, title: (() => { try { const u = new URL(args.url); return u.hostname.replace(/^www\./, '') + (u.pathname === '/search' ? ` · ${u.searchParams.get('q')}` : ''); } catch { return args.url; } })(), detail: 'Open in browser' };
    case 'open_app':
      return { ...meta, title: `${args.app.charAt(0).toUpperCase()}${args.app.slice(1)}${args.query ? `: ${args.query}` : ''}`, detail: 'Open the app' };
    case 'set_timer':
      return { ...meta, title: args.label ? `${args.label}` : `${args.minutes} min timer`, detail: `${args.minutes} min` };
    case 'open_maps':
      return { ...meta, title: args.query, detail: args.mode === 'navigate' ? 'Navigate in Google Maps' : 'Show in Google Maps' };
    case 'ask_user':
      return { ...meta, title: args.question, detail: '' };
    case 'summarize_day':
      return { ...meta, title: args.summary, detail: '' };
    default:
      return { ...meta, title: tool, detail: JSON.stringify(args) };
  }
}
