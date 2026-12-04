import { ArrowUpRight } from 'lucide-react';
import { markOpened, openLink } from '../executor.js';

/** The one way to launch another app. A real <a href>: the browser only launches apps from a genuine tap. */
export default function OpenLink({ link, timelineId, primary, small, className = '' }) {
  if (!link) return null;
  const cls = `${primary ? 'btn-primary' : 'btn-ghost'} shrink-0 gap-1 ${small ? 'px-3 py-1.5 text-xs' : 'px-4 py-2.5 text-sm'} ${className}`;
  const opened = () => markOpened(timelineId);
  if (link.kind === 'ics') {
    return (
      <button
        type="button"
        className={cls}
        onClick={() => {
          openLink(link);
          opened();
        }}
      >
        {link.label}
        <ArrowUpRight className="size-3.5" />
      </button>
    );
  }
  return (
    <a href={link.url} {...(link.newTab || /^https?:/i.test(link.url) ? { target: '_blank' } : {})} rel="noopener noreferrer" className={cls} onClick={opened}>
      {link.label}
      <ArrowUpRight className="size-3.5" />
    </a>
  );
}
