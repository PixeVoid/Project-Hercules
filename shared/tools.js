// Tool schemas shared by the serverless agent (api/agent.js) and the client.
// Generic JSON Schema: mapped to Claude `input_schema`, Gemini/OpenAI `parameters`.

export const MVP_TOOLS = [
  {
    name: 'create_reminder',
    description: "Schedule a reminder notification on the user's phone at a specific time.",
    parameters: {
      type: 'object',
      properties: {
        text: { type: 'string', description: 'What to remind the user about, short.' },
        datetime: { type: 'string', description: 'ISO 8601 with timezone offset, e.g. 2026-12-05T10:00:00+05:30' },
      },
      required: ['text', 'datetime'],
    },
  },
  {
    name: 'add_task',
    description: "Add a to-do item to the user's task list.",
    parameters: {
      type: 'object',
      properties: {
        title: { type: 'string' },
        due: { type: 'string', description: 'Optional ISO 8601 date or datetime.' },
        priority: { type: 'string', enum: ['low', 'medium', 'high'] },
      },
      required: ['title'],
    },
  },
  {
    name: 'add_to_list',
    description: 'Add one or more items to a named list such as groceries or packing.',
    parameters: {
      type: 'object',
      properties: {
        list_name: { type: 'string', description: "Lowercase list name, e.g. 'groceries'." },
        items: { type: 'array', items: { type: 'string' }, minItems: 1 },
      },
      required: ['list_name', 'items'],
    },
  },
  {
    name: 'draft_email',
    description: 'Write an email draft for the user to review and send from their mail app.',
    parameters: {
      type: 'object',
      properties: {
        to: { type: 'string', description: "Email address if known, else the person's name or role (e.g. 'landlord')." },
        subject: { type: 'string' },
        body: { type: 'string', description: 'Polite, concise email body, signed as the user.' },
      },
      required: ['to', 'subject', 'body'],
    },
  },
  {
    name: 'add_calendar_event',
    description: 'Create a calendar event the user can add to their phone calendar.',
    parameters: {
      type: 'object',
      properties: {
        title: { type: 'string' },
        start: { type: 'string', description: 'ISO 8601 with offset.' },
        end: { type: 'string', description: 'ISO 8601 with offset. Default start + 1 hour.' },
        location: { type: 'string' },
        notes: { type: 'string' },
      },
      required: ['title', 'start'],
    },
  },
];

export const STRETCH_TOOLS = [
  {
    name: 'update_item',
    description:
      "Change a previously created reminder, task, list item or event. Use for follow-ups like 'move that to Saturday' or 'make it 9am'.",
    parameters: {
      type: 'object',
      properties: {
        item_type: { type: 'string', enum: ['reminder', 'task', 'list_item', 'event'] },
        item_id: { type: 'integer', description: 'Id from the recent context.' },
        changes: {
          type: 'object',
          description:
            'Only the fields to change, using the same field names as the create tool: reminder {text, datetime}, task {title, due, priority}, list_item {item}, event {title, start, end, location}.',
          properties: {
            text: { type: 'string' },
            datetime: { type: 'string' },
            title: { type: 'string' },
            due: { type: 'string' },
            priority: { type: 'string', enum: ['low', 'medium', 'high'] },
            item: { type: 'string' },
            start: { type: 'string' },
            end: { type: 'string' },
            location: { type: 'string' },
          },
        },
      },
      required: ['item_type', 'item_id', 'changes'],
    },
  },
  {
    name: 'send_message',
    description: 'Prepare a WhatsApp, Telegram or SMS message for the user to send. It opens the chat with the text filled in; the user taps send. Never say it was sent.',
    parameters: {
      type: 'object',
      properties: {
        channel: { type: 'string', enum: ['whatsapp', 'telegram', 'sms'] },
        to: { type: 'string', description: 'Phone number if known, else name.' },
        text: { type: 'string' },
      },
      required: ['channel', 'to'],
    },
  },
  {
    name: 'set_timer',
    description: 'Start a countdown timer.',
    parameters: {
      type: 'object',
      properties: { minutes: { type: 'number' }, label: { type: 'string' } },
      required: ['minutes'],
    },
  },
  {
    name: 'open_maps',
    description: 'Prepare Google Maps for a place search or turn-by-turn navigation. The user taps Open to launch it.',
    parameters: {
      type: 'object',
      properties: { query: { type: 'string' }, mode: { type: 'string', enum: ['search', 'navigate'], description: 'navigate for directions / take me to; search to show a place.' } },
      required: ['query'],
    },
  },
  {
    name: 'set_alarm',
    description: 'Set an alarm that rings (with sound and vibration) at a time of day, e.g. "wake me up at 7". time is 24-hour HH:MM. Add date (YYYY-MM-DD) only if the user names a day; otherwise the next occurrence is used.',
    parameters: {
      type: 'object',
      properties: {
        time: { type: 'string', description: '24-hour HH:MM, e.g. 06:30' },
        date: { type: 'string', description: 'Optional YYYY-MM-DD.' },
        label: { type: 'string', description: 'Optional short label, e.g. Gym.' },
      },
      required: ['time'],
    },
  },
  {
    name: 'open_url',
    description: 'Prepare to open a website or a web search in the browser. Use a full https URL, or a Google search URL for searches. The user taps Open to launch it.',
    parameters: { type: 'object', properties: { url: { type: 'string', description: 'https://… address.' } }, required: ['url'] },
  },
  {
    name: 'make_call',
    description: 'Prepare a phone call to a contact name or number. Opens the dialer; the user taps call.',
    parameters: { type: 'object', properties: { to: { type: 'string', description: 'Contact name or phone number.' } }, required: ['to'] },
  },
  {
    name: 'open_app',
    description: 'Prepare to open an installed app (optionally with a search or play query). The user taps Open to launch it.',
    parameters: {
      type: 'object',
      properties: {
        app: { type: 'string', enum: ['whatsapp', 'telegram', 'maps', 'youtube', 'spotify', 'instagram', 'gmail', 'chrome', 'camera', 'settings', 'gpay', 'phonepe', 'paytm', 'photos', 'playstore', 'calculator', 'clock', 'dialer'] },
        query: { type: 'string', description: 'Optional search or song/video to look for (youtube, spotify, instagram).' },
      },
      required: ['app'],
    },
  },
  {
    name: 'ask_user',
    description: 'Ask ONE short clarifying question when a required detail is missing and cannot be reasonably guessed.',
    parameters: {
      type: 'object',
      properties: { question: { type: 'string' } },
      required: ['question'],
    },
  },
  {
    name: 'summarize_day',
    description: "Give the user a spoken-style summary of their day from the provided data.",
    parameters: {
      type: 'object',
      properties: { summary: { type: 'string' } },
      required: ['summary'],
    },
  },
];

export const ALL_TOOLS = [...MVP_TOOLS, ...STRETCH_TOOLS];
export const TOOL_NAMES = new Set(ALL_TOOLS.map((t) => t.name));

// Fields that must parse as dates if present.
const DATE_FIELDS = { create_reminder: ['datetime'], add_task: ['due'], add_calendar_event: ['start', 'end'] };

const isDate = (s) => typeof s === 'string' && !Number.isNaN(Date.parse(s));

/** Validate one action against its schema. Returns a cleaned action or null. */
export function validateAction(action) {
  if (!action || !TOOL_NAMES.has(action.tool)) return null;
  const schema = ALL_TOOLS.find((t) => t.name === action.tool).parameters;
  const args = { ...(action.args || {}) };
  for (const key of schema.required || []) {
    const v = args[key];
    if (v === undefined || v === null || v === '') return null;
  }
  for (const [key, prop] of Object.entries(schema.properties)) {
    const v = args[key];
    if (v === undefined || v === null) {
      delete args[key];
      continue;
    }
    if (prop.type === 'string' && typeof v !== 'string') args[key] = String(v);
    if (prop.type === 'string' && typeof args[key] === 'string') args[key] = args[key].replace(/\\n/g, '\n').trim();
    if (prop.type === 'number' && typeof v !== 'number') {
      const n = Number(v);
      if (Number.isNaN(n)) return null;
      args[key] = n;
    }
    if (prop.type === 'integer') {
      const n = parseInt(v, 10);
      if (Number.isNaN(n)) return null;
      args[key] = n;
    }
    if (prop.type === 'array') {
      const arr = (Array.isArray(v) ? v : [v]).map(String).map((s) => s.trim()).filter(Boolean);
      if (prop.minItems && arr.length < prop.minItems) return null;
      args[key] = arr;
    }
    if (prop.enum && !prop.enum.includes(args[key])) {
      if (schema.required?.includes(key)) return null;
      delete args[key];
    }
  }
  for (const f of DATE_FIELDS[action.tool] || []) {
    if (args[f] !== undefined && !isDate(args[f])) {
      if (schema.required?.includes(f)) return null;
      delete args[f];
    }
  }
  if (action.tool === 'add_to_list') args.list_name = args.list_name.toLowerCase().trim();
  if (action.tool === 'set_timer' && !(args.minutes > 0)) return null;
  if (action.tool === 'set_alarm') {
    const m = /^(\d{1,2}):(\d{2})$/.exec(args.time);
    if (!m || +m[1] > 23 || +m[2] > 59) return null;
    args.time = `${String(+m[1]).padStart(2, '0')}:${m[2]}`;
    if (args.date && !/^\d{4}-\d{2}-\d{2}$/.test(args.date) && args.date !== 'tomorrow') delete args.date;
  }
  return { tool: action.tool, args };
}
