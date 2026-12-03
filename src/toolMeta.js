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
  create_reminder: { icon: '⏰', label: 'Reminder', tint: 'amber' },
  add_task: { icon: '✅', label: 'Task', tint: 'green' },
  add_to_list: { icon: '🛒', label: 'List', tint: 'teal' },
  draft_email: { icon: '✉️', label: 'Email draft', tint: 'blue' },
  add_calendar_event: { icon: '📅', label: 'Calendar', tint: 'violet' },
  update_item: { icon: '✏️', label: 'Update', tint: 'slate' },
  send_message: { icon: '💬', label: 'Message', tint: 'green' },
  set_timer: { icon: '⏱️', label: 'Timer', tint: 'amber' },
  open_maps: { icon: '🗺️', label: 'Maps', tint: 'teal' },
  ask_user: { icon: '❓', label: 'Question', tint: 'slate' },
  summarize_day: { icon: '☀️', label: 'Your day', tint: 'amber' },
};

const listIcon = (name) =>
  /grocer|food|shop/.test(name) ? '🛒' : /pack|trip|travel/.test(name) ? '🧳' : /gift/.test(name) ? '🎁' : '📝';

/** { icon, title, detail } for showing an action to a human. */
export function describe({ tool, args = {} }) {
  const meta = TOOL_META[tool] || { icon: '•', label: tool };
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
      return { ...meta, title: args.text, detail: `${args.channel === 'whatsapp' ? 'WhatsApp' : 'SMS'}${args.to ? ` to ${args.to}` : ''}` };
    case 'set_timer':
      return { ...meta, title: args.label ? `${args.label}` : `${args.minutes} min timer`, detail: `${args.minutes} min` };
    case 'open_maps':
      return { ...meta, title: args.query, detail: 'Google Maps' };
    case 'ask_user':
      return { ...meta, title: args.question, detail: '' };
    case 'summarize_day':
      return { ...meta, title: args.summary, detail: '' };
    default:
      return { ...meta, title: tool, detail: JSON.stringify(args) };
  }
}
