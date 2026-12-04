// Custom duotone icon set: a soft filled shape under a rounded 1.8px outline.
// All icons inherit `currentColor`, so tints and active states come from CSS.

function Ic({ tint, children, ...p }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" {...p}>
      {tint && <path d={tint} fill="currentColor" fillOpacity=".2" stroke="none" />}
      {children}
    </svg>
  );
}
const P = (d, extra) => <path d={d} {...extra} />;

const HOME = 'M4 11l8-7 8 7v8a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1z';
export const HomeIcon = (p) => (
  <Ic tint={HOME} {...p}>
    {P(HOME)}
    {P('M10 20v-5h4v5')}
  </Ic>
);

const SQ = (x, y, w, h, r) => `M${x + r} ${y}h${w - 2 * r}a${r} ${r} 0 0 1 ${r} ${r}v${h - 2 * r}a${r} ${r} 0 0 1-${r} ${r}h-${w - 2 * r}a${r} ${r} 0 0 1-${r}-${r}v-${h - 2 * r}a${r} ${r} 0 0 1 ${r}-${r}z`;

export const ListIcon = (p) => (
  <Ic tint={SQ(4, 4, 16, 16, 5)} {...p}>
    {P(SQ(4, 4, 16, 16, 5))}
    {P('M8.5 9h7M8.5 12.5h7M8.5 16h4')}
  </Ic>
);

const CHAT = 'M4 7a3 3 0 0 1 3-3h10a3 3 0 0 1 3 3v6a3 3 0 0 1-3 3h-5l-4.5 4v-4H7a3 3 0 0 1-3-3z';
export const ChatIcon = (p) => (
  <Ic tint={CHAT} {...p}>
    {P(CHAT)}
    {P('M9 10h.01M12 10h.01M15 10h.01', { strokeWidth: 2.6 })}
  </Ic>
);

export const PulseIcon = (p) => (
  <Ic tint="M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18z" {...p}>
    {P('M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18z', { strokeOpacity: 0.35 })}
    {P('M3.5 12.5H7l2.3-5.5 4 11 2.2-5.5h5')}
  </Ic>
);

export const GearIcon = (p) => (
  <Ic tint="M12 5.5a6.5 6.5 0 1 0 0 13 6.5 6.5 0 0 0 0-13z" {...p}>
    {P('M12 5.5a6.5 6.5 0 1 0 0 13 6.5 6.5 0 0 0 0-13z')}
    {P('M12 9.5a2.5 2.5 0 1 0 0 5 2.5 2.5 0 0 0 0-5z')}
    {P('M12 2.5v3M12 18.5v3M2.5 12h3M18.5 12h3M5.3 5.3l2.1 2.1M16.6 16.6l2.1 2.1M5.3 18.7l2.1-2.1M16.6 7.4l2.1-2.1')}
  </Ic>
);

export const MicIcon = (p) => (
  <Ic tint={SQ(9, 3, 6, 11, 3)} {...p}>
    {P(SQ(9, 3, 6, 11, 3))}
    {P('M5.5 11a6.5 6.5 0 0 0 13 0M12 17.5V21')}
  </Ic>
);

export const StopIcon = (p) => (
  <svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true" {...p}>
    <rect x="6.5" y="6.5" width="11" height="11" rx="3" />
  </svg>
);

export const SendIcon = (p) => <Ic {...p}>{P('M12 19V5M6 11l6-6 6 6')}</Ic>;

export const MoonIcon = (p) => (
  <Ic tint="M20 14.5A8 8 0 0 1 9.5 4 8 8 0 1 0 20 14.5z" {...p}>
    {P('M20 14.5A8 8 0 0 1 9.5 4 8 8 0 1 0 20 14.5z')}
  </Ic>
);

export const SunIcon = (p) => (
  <Ic tint="M12 8a4 4 0 1 0 0 8 4 4 0 0 0 0-8z" {...p}>
    {P('M12 8a4 4 0 1 0 0 8 4 4 0 0 0 0-8z')}
    {P('M12 2.5v2M12 19.5v2M2.5 12h2M19.5 12h2M5.3 5.3l1.4 1.4M17.3 17.3l1.4 1.4M5.3 18.7l1.4-1.4M17.3 6.7l1.4-1.4')}
  </Ic>
);

export const ComposeIcon = (p) => (
  <Ic tint={SQ(4, 4, 16, 16, 5)} {...p}>
    {P('M13 4H9a5 5 0 0 0-5 5v6a5 5 0 0 0 5 5h6a5 5 0 0 0 5-5v-4')}
    {P('M9.5 14.5l.6-3.2 6.7-6.7a1.7 1.7 0 0 1 2.4 2.4l-6.7 6.7z')}
  </Ic>
);

const BELL = 'M6 16v-5a6 6 0 0 1 12 0v5l1.5 2h-15z';
export const BellIcon = (p) => (
  <Ic tint={BELL} {...p}>
    {P(BELL)}
    {P('M10 21h4')}
  </Ic>
);

export const CheckCircleIcon = (p) => (
  <Ic tint="M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18z" {...p}>
    {P('M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18z')}
    {P('M8 12.5l2.7 2.7L16 9.5')}
  </Ic>
);

const BASKET = 'M4 10h16l-1.4 8.6a1.5 1.5 0 0 1-1.5 1.3H6.9a1.5 1.5 0 0 1-1.5-1.3z';
export const BasketIcon = (p) => (
  <Ic tint={BASKET} {...p}>
    {P(BASKET)}
    {P('M8 10l3-6M16 10l-3-6')}
  </Ic>
);

export const MailIcon = (p) => (
  <Ic tint={SQ(3, 5, 18, 14, 3)} {...p}>
    {P(SQ(3, 5, 18, 14, 3))}
    {P('M4 8.5l8 5.5 8-5.5')}
  </Ic>
);

export const CalendarIcon = (p) => (
  <Ic tint={SQ(4, 5, 16, 15, 3)} {...p}>
    {P(SQ(4, 5, 16, 15, 3))}
    {P('M4 10h16M8 3v4M16 3v4')}
  </Ic>
);

const PEN = 'M5 19l1-4L16 5a2 2 0 0 1 3 3L9 18z';
export const PencilIcon = (p) => (
  <Ic tint={PEN} {...p}>
    {P(PEN)}
  </Ic>
);

export const TimerIcon = (p) => (
  <Ic tint="M12 5a8 8 0 1 0 0 16 8 8 0 0 0 0-16z" {...p}>
    {P('M12 5a8 8 0 1 0 0 16 8 8 0 0 0 0-16z')}
    {P('M12 9v4.5l2.5 1.5M9.5 2.5h5')}
  </Ic>
);

const PIN = 'M12 21s-6.5-5.5-6.5-11a6.5 6.5 0 0 1 13 0c0 5.5-6.5 11-6.5 11z';
export const PinIcon = (p) => (
  <Ic tint={PIN} {...p}>
    {P(PIN)}
    {P('M12 7.8a2.2 2.2 0 1 0 0 4.4 2.2 2.2 0 0 0 0-4.4z')}
  </Ic>
);

export const HelpIcon = (p) => (
  <Ic tint="M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18z" {...p}>
    {P('M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18z')}
    {P('M9.6 9.6a2.5 2.5 0 1 1 3.9 2c-.9.6-1.5 1.1-1.5 2.2M12 17h.01', { strokeWidth: 2 })}
  </Ic>
);

export const SuitcaseIcon = (p) => (
  <Ic tint={SQ(4, 8, 16, 12, 3)} {...p}>
    {P(SQ(4, 8, 16, 12, 3))}
    {P('M9 8V6.5A1.5 1.5 0 0 1 10.5 5h3A1.5 1.5 0 0 1 15 6.5V8M4 13.5h16')}
  </Ic>
);

export const GiftIcon = (p) => (
  <Ic tint={SQ(4, 10, 16, 10, 2)} {...p}>
    {P(SQ(4, 10, 16, 10, 2))}
    {P('M12 10v10M3.5 7h17v3h-17zM12 7C10 4 7 4 7 6s3 1 5 1zm0 0c2-3 5-3 5-1s-3 1-5 1z')}
  </Ic>
);

export const NoteIcon = (p) => (
  <Ic tint={SQ(5, 3, 14, 18, 3)} {...p}>
    {P(SQ(5, 3, 14, 18, 3))}
    {P('M9 8.5h6M9 12h6M9 15.5h3.5')}
  </Ic>
);

export const WaterIcon = (p) => (
  <Ic tint="M12 3.5s6 6.2 6 10.5a6 6 0 0 1-12 0c0-4.3 6-10.5 6-10.5z" {...p}>
    {P('M12 3.5s6 6.2 6 10.5a6 6 0 0 1-12 0c0-4.3 6-10.5 6-10.5z')}
  </Ic>
);

export const CupIcon = (p) => (
  <Ic tint="M5 9h11v5a5 5 0 0 1-5 5H10a5 5 0 0 1-5-5z" {...p}>
    {P('M5 9h11v5a5 5 0 0 1-5 5H10a5 5 0 0 1-5-5z')}
    {P('M16 10.5h1.5a2.5 2.5 0 0 1 0 5H15.5M8 3.5c-.8 1 .8 1.5 0 2.5M12 3.5c-.8 1 .8 1.5 0 2.5')}
  </Ic>
);

export const PhoneIcon = (p) => (
  <Ic tint="M6.5 3.5l3 .8 1 4-2.2 1.4a11 11 0 0 0 5.5 5.5l1.4-2.2 4 1 .8 3a2 2 0 0 1-2 2.4A15.5 15.5 0 0 1 4.1 5.5a2 2 0 0 1 2.4-2z" {...p}>
    {P('M6.5 3.5l3 .8 1 4-2.2 1.4a11 11 0 0 0 5.5 5.5l1.4-2.2 4 1 .8 3a2 2 0 0 1-2 2.4A15.5 15.5 0 0 1 4.1 5.5a2 2 0 0 1 2.4-2z')}
  </Ic>
);

export const AppsIcon = (p) => (
  <Ic tint={SQ(4, 4, 7, 7, 2)} {...p}>
    {P(SQ(4, 4, 7, 7, 2))}
    {P(SQ(13, 4, 7, 7, 2))}
    {P(SQ(4, 13, 7, 7, 2))}
    {P(SQ(13, 13, 7, 7, 2))}
  </Ic>
);
