/**
 * Full-width welcome card at the top of the dashboard (owner-approved design, 2026-12-13).
 *
 * - Keeps the dashboard's greeting as the page <h1>; the rotating messages are <h2>s under it.
 * - Nine owner-written messages, each with its own animated illustration (WelcomeScenes.tsx).
 * - Rotates every `intervalMs`, or on a click on an indicator. Pauses while the pointer is over the
 *   card, while focus is inside it, while the tab is hidden, and when the user presses the pause
 *   button (WCAG 2.2.2). Starts paused when the device asks for reduced motion.
 * - Uses the project font stack and only the identity palette (slate scale and white). The accent
 *   follows the user's existing functional accent mode through --section-accent.
 * - No inline style attributes (strict same-origin CSP).
 */
import { lazy, Suspense, useEffect, useState } from 'react';
import { Pause, Play, Settings2 } from 'lucide-react';
import { Building2, CalendarDays } from '../../shared/ui/solidGlyphs';
import type { WelcomeSceneId } from './WelcomeScenes';

// The drawings are a separate chunk so they do not grow the main bundle.
const WelcomeScene = lazy(() => import('./WelcomeScenes'));

export type WelcomeTone = 'dark' | 'light';

type WelcomeMessage = {
  id: WelcomeSceneId;
  /** Headline text before the emphasised words. */
  start: string;
  /** Emphasised words. */
  accent: string;
  /** Headline text after the emphasised words. */
  end?: string;
  description?: string;
};

type Props = {
  isArabic: boolean;
  /** The dashboard's greeting heading, e.g. «مرحبًا، أحمد». */
  greeting: string;
  /** e.g. «الفرع النشط: الخرطوم», or the "no branch" text. */
  branchLabel: string;
  dateLabel: string;
  /** The existing dashboard customization toggle, when the user may customize. */
  customize?: { label: string; expanded: boolean; onToggle: () => void };
  tone?: WelcomeTone;
  intervalMs?: number;
};

type NonEmpty<T> = readonly [T, ...T[]];

const AR_MESSAGES: NonEmpty<WelcomeMessage> = [
  { id: 'coffee', start: '', accent: 'القهوة أولاً', end: '، وبعدها ننجز كل شيء', description: 'صالتك تعمل بسلاسة أكثر من إسبرسو الصباح.' },
  { id: 'team', start: 'العمل الجماعي يحقق ', accent: 'البطولات', description: 'التيم يعمل في تناسق تام، والدور عليك.' },
  { id: 'iron', start: '', accent: 'الحديد', end: ' لا يكذب أبداً', description: 'الأعضاء يحبون الحماس، وأنت الواجهة.' },
  { id: 'revenue', start: '', accent: 'الإيرادات', end: ' على الطيار الآلي', description: 'أنت فقط ابتسم للعملاء.' },
  { id: 'smart', start: 'اعمل ', accent: 'بذكاء', end: '، لا بمجهود أكبر' },
  { id: 'home', start: 'صالتك هي ', accent: 'بيتك الثاني', description: 'حافظ على مكان عملك نظيفاً ومرتباً.' },
  { id: 'istighfar', start: 'املأ أوقات الفراغ ', accent: 'بالاستغفار', description: 'لا تنسَ ذكر الله.' },
  { id: 'smile', start: 'أنا على تنظيم عملك، أنت فقط ', accent: 'ابتسم للعملاء', description: 'حقّق الإيرادات، وسجّل العملاء.' },
  { id: 'quran', start: 'نحن في الصباح ', accent: 'مستمعون للقرآن', description: 'هذه عادة لنا كموظفي استقبال، لا تغيّرها.' },
];

const EN_MESSAGES: NonEmpty<WelcomeMessage> = [
  { id: 'coffee', start: '', accent: 'Coffee first', end: ', then we get everything done', description: 'Your gym runs smoother than a morning espresso.' },
  { id: 'team', start: 'Teamwork wins ', accent: 'championships', description: 'The team is in perfect sync, and it is your turn.' },
  { id: 'iron', start: '', accent: 'Iron', end: ' never lies', description: 'Members love energy, and you are the face of the gym.' },
  { id: 'revenue', start: '', accent: 'Revenue', end: ' on autopilot', description: 'You just smile at the customers.' },
  { id: 'smart', start: 'Work ', accent: 'smarter', end: ', not harder' },
  { id: 'home', start: 'Your gym is your ', accent: 'second home', description: 'Keep your workplace clean and tidy.' },
  { id: 'istighfar', start: 'Fill your free moments with ', accent: 'istighfar', description: 'Do not forget the remembrance of Allah.' },
  { id: 'smile', start: 'I organise your work, you just ', accent: 'smile at the customers', description: 'Bring in the revenue and register the customers.' },
  { id: 'quran', start: 'In the morning we ', accent: 'listen to the Quran', description: 'This is our habit as reception staff, so keep it.' },
];

// Only the slate scale and white, as already used across the dashboard.
const TONES = {
  dark: {
    card: 'border-slate-800 bg-linear-to-br from-slate-950 via-slate-900 to-slate-800',
    chip: 'border-slate-700 bg-slate-900 text-slate-200',
    button: 'border-white bg-white text-slate-900 hover:bg-slate-100',
    greeting: 'text-slate-400',
    headline: 'text-slate-300',
    accent: 'text-white',
    body: 'text-slate-400',
    dot: 'bg-slate-500',
    track: 'fill-slate-700',
    progress: 'fill-white',
    control: 'text-slate-400 hover:text-white',
  },
  light: {
    card: 'border-slate-200 bg-linear-to-br from-white to-slate-50',
    chip: 'border-slate-200 bg-white text-slate-600',
    button: 'border-slate-300 bg-white text-slate-900 hover:bg-slate-50',
    greeting: 'text-slate-500',
    headline: 'text-slate-600',
    accent: 'text-slate-950',
    body: 'text-slate-600',
    dot: 'bg-slate-500',
    track: 'fill-slate-200',
    progress: 'fill-slate-900',
    control: 'text-slate-600 hover:text-slate-950',
  },
} as const;

const TICK_MS = 100;
const INDICATOR_WIDTH = 36;
const FOCUS_RING = 'focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-slate-500';

function prefersReducedMotion(): boolean {
  return typeof window !== 'undefined'
    && typeof window.matchMedia === 'function'
    && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}

export default function WelcomeHero({
  isArabic,
  greeting,
  branchLabel,
  dateLabel,
  customize,
  tone = 'dark',
  intervalMs = 6000,
}: Props) {
  const slides = isArabic ? AR_MESSAGES : EN_MESSAGES;
  const count = slides.length;
  const [position, setPosition] = useState({ index: 0, elapsed: 0 });
  const [paused, setPaused] = useState(prefersReducedMotion);
  const [hovered, setHovered] = useState(false);
  const [focused, setFocused] = useState(false);
  const [pageHidden, setPageHidden] = useState(false);

  const running = !paused && !hovered && !focused && !pageHidden && count > 1;
  const current = position.index % count;
  const activeSlide = slides[current] ?? slides[0];
  const progressWidth = Math.round(INDICATOR_WIDTH * Math.min(1, position.elapsed / intervalMs) * 10) / 10;
  const c = TONES[tone];

  useEffect(() => {
    const onVisibilityChange = () => setPageHidden(document.hidden);
    document.addEventListener('visibilitychange', onVisibilityChange);
    return () => document.removeEventListener('visibilitychange', onVisibilityChange);
  }, []);

  useEffect(() => {
    if (!running) return undefined;
    const timer = window.setInterval(() => {
      setPosition(({ index, elapsed }) => (elapsed + TICK_MS >= intervalMs
        ? { index: (index + 1) % count, elapsed: 0 }
        : { index, elapsed: elapsed + TICK_MS }));
    }, TICK_MS);
    return () => window.clearInterval(timer);
  }, [running, intervalMs, count]);

  const text = isArabic
    ? {
      carousel: 'عرض متتابع',
      region: 'رسائل الترحيب',
      slide: 'رسالة',
      overview: 'نظرة عامة',
      choose: 'اختيار الرسالة',
      pause: 'إيقاف التبديل التلقائي',
      play: 'تشغيل التبديل التلقائي',
      position: (i: number) => `${i + 1} من ${count}`,
      dot: (i: number) => `الرسالة ${i + 1} من ${count}`,
    }
    : {
      carousel: 'carousel',
      region: 'Welcome messages',
      slide: 'slide',
      overview: 'Overview',
      choose: 'Choose a message',
      pause: 'Pause automatic rotation',
      play: 'Start automatic rotation',
      position: (i: number) => `${i + 1} of ${count}`,
      dot: (i: number) => `Message ${i + 1} of ${count}`,
    };

  const chip = `inline-flex min-h-8 items-center gap-1.5 rounded-full border px-3 text-xs font-bold ${c.chip}`;

  return (
    <section
      aria-label={text.region}
      aria-roledescription={text.carousel}
      className={`welcome-hero relative overflow-hidden rounded-3xl border px-[18px] pb-2.5 pt-5 sm:px-9 sm:pb-3 sm:pt-[26px] ${c.card}`}
      data-tone={tone}
      onBlur={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget as Node | null)) setFocused(false);
      }}
      onFocus={() => setFocused(true)}
      onMouseEnter={() => setHovered(true)}
      onMouseLeave={() => setHovered(false)}
    >
      <div className="flex flex-wrap items-center gap-6">
        <div className="flex min-w-0 flex-[1_1_380px] flex-col gap-3">
          <div className="flex flex-wrap items-center gap-2">
            <span className={chip}>{text.overview}</span>
            <span className={chip}><Building2 aria-hidden="true" className="h-4 w-4 shrink-0" />{branchLabel}</span>
            <span className={chip}><CalendarDays aria-hidden="true" className="h-4 w-4 shrink-0" />{dateLabel}</span>
            {customize && (
              <button
                aria-expanded={customize.expanded}
                className={`ms-auto inline-flex min-h-11 items-center gap-2 rounded-[14px] border px-4 text-sm font-extrabold ${c.button} ${FOCUS_RING}`}
                onClick={customize.onToggle}
                type="button"
              >
                <Settings2 aria-hidden="true" className="h-[18px] w-[18px]" />{customize.label}
              </button>
            )}
          </div>

          <h1 className={`mt-0.5 text-base font-bold leading-6 ${c.greeting}`}>{greeting}</h1>

          <div aria-live={paused ? 'polite' : 'off'} className="grid">
            {slides.map((slide, i) => {
              const active = i === current;
              return (
                <div
                  aria-hidden={!active}
                  aria-label={text.position(i)}
                  aria-roledescription={text.slide}
                  className={`col-start-1 row-start-1 flex flex-col gap-2.5 transition-[opacity,transform,visibility] duration-[450ms] ease-out ${active ? 'visible translate-y-0 opacity-100' : 'invisible translate-y-2.5 opacity-0'}`}
                  key={slide.id}
                  role="group"
                >
                  <h2 className={`text-2xl font-black leading-[1.3] sm:text-[30px] ${c.headline}`}>
                    {slide.start}
                    <span className={`welcome-hero-accent ${c.accent}`}>{slide.accent}</span>
                    {slide.end}
                  </h2>
                  {slide.description && <p className={`max-w-[58ch] text-[15px] leading-7 sm:text-base ${c.body}`}>{slide.description}</p>}
                </div>
              );
            })}
          </div>
        </div>

        <div aria-hidden="true" className="welcome-hero-art relative order-first h-[190px] basis-full sm:order-none sm:h-60 sm:flex-[0_0_400px]">
          {/* Keyed by message: the illustration enters together with the new text. */}
          <div className="welcome-hero-enter size-full" key={activeSlide.id}>
            <Suspense fallback={null}>
              <WelcomeScene id={activeSlide.id} />
            </Suspense>
          </div>
        </div>
      </div>

      {count > 1 && (
        <div className="mt-2.5 flex items-center justify-center gap-0.5">
          <div aria-label={text.choose} className="flex items-center" role="group">
            {slides.map((slide, i) => {
              const active = i === current;
              return (
                <button
                  aria-current={active ? 'true' : undefined}
                  aria-label={text.dot(i)}
                  className={`grid h-11 place-items-center rounded-full ${active ? 'w-[52px]' : 'w-7'} ${FOCUS_RING}`}
                  key={slide.id}
                  onClick={() => setPosition({ index: i, elapsed: 0 })}
                  type="button"
                >
                  {active ? (
                    <svg aria-hidden="true" className="block h-2 w-9" viewBox={`0 0 ${INDICATOR_WIDTH} 8`}>
                      <rect className={c.track} height="8" rx="4" width={INDICATOR_WIDTH} />
                      <rect
                        className={`welcome-hero-progress ${c.progress}`}
                        height="8"
                        rx="4"
                        width={progressWidth}
                        x={isArabic ? INDICATOR_WIDTH - progressWidth : 0}
                      />
                    </svg>
                  ) : (
                    <span className={`block size-2 rounded-full ${c.dot}`} />
                  )}
                </button>
              );
            })}
          </div>
          <button
            aria-label={paused ? text.play : text.pause}
            className={`grid size-11 place-items-center rounded-full ${c.control} ${FOCUS_RING}`}
            onClick={() => setPaused((value) => !value)}
            type="button"
          >
            {paused ? <Play aria-hidden="true" className="h-[18px] w-[18px]" /> : <Pause aria-hidden="true" className="h-[18px] w-[18px]" />}
          </button>
        </div>
      )}
    </section>
  );
}
