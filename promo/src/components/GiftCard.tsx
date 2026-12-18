export function BonusCoinIcon({
  className = 'h-10 w-10',
  stroke = '#2A2018',
  strokeWidth = 3,
}: {
  className?: string;
  stroke?: string;
  strokeWidth?: number;
}) {
  return (
    <svg className={className} viewBox="0 0 40 40" fill="none" aria-hidden="true">
      <ellipse cx="20" cy="20" rx="17" ry="11" stroke={stroke} strokeWidth={strokeWidth} />
      <ellipse cx="20" cy="20" rx="9" ry="5" stroke={stroke} strokeWidth={strokeWidth} />
    </svg>
  );
}

export function GiftCard() {
  return (
    <div
      className="rv relative order-first mt-5 grid place-items-center py-6 md:order-0 md:mt-0 md:py-5"
      aria-hidden="true"
    >
      <div className="absolute aspect-[1.6] w-[min(320px,80%)] translate-x-[54px] -translate-y-[10px] rotate-[15deg] rounded-[26px] bg-[#7A7570] opacity-35 blur-[0.3px] md:w-[min(380px,88%)]" />
      <div className="absolute aspect-[1.6] w-[min(320px,80%)] translate-x-[26px] -translate-y-[6px] rotate-[9deg] rounded-[26px] bg-[#7A7570] opacity-55 blur-[0.3px] md:w-[min(380px,88%)]" />

      <div className="gift-card-surface gift-card-float relative aspect-[1.6] w-[min(320px,86%)] overflow-hidden rounded-[26px] px-6 py-[22px] shadow-[0_30px_50px_-18px_rgba(200,99,30,0.45)] md:w-[min(380px,92%)]">
        <div className="gift-card-ribbon pointer-events-none absolute top-[-10px] right-[62px] bottom-[-10px] w-[22px]" />

        <svg className="absolute top-[14px] right-[20px] h-16 w-16" viewBox="0 0 64 64" fill="none">
          <path
            d="M32 38C22 38 8 34 8 22c0-7 7-10 13-7 6 3 9 12 11 23Z"
            fill="#C8631E"
          />
          <path
            d="M32 38c10 0 24-4 24-16 0-7-7-10-13-7-6 3-9 12-11 23Z"
            fill="#D9742A"
          />
          <path
            d="M32 38c-4 6-8 14-14 20M32 38c4 6 8 14 14 20"
            stroke="#C8631E"
            strokeWidth="5"
            strokeLinecap="round"
          />
          <circle cx="32" cy="37" r="6" fill="#A84F14" />
        </svg>

        <div className="text-[13px] font-bold text-[#5A3E22]">Ваш новогодний подарок</div>

        <div className="font-display mt-1.5 flex items-center gap-2.5 text-[42px] leading-none font-extrabold tracking-[-0.03em] text-ink tabular-nums sm:text-[52px]">
          <span>+2000</span>
          <BonusCoinIcon className="h-9 w-9 shrink-0 sm:h-10 sm:w-10" />
        </div>

        <div className="mt-2 text-[13px] font-bold text-[#A3621E]">бонусов = 2000 ₽</div>

        <div className="absolute right-6 bottom-[18px] left-6 flex items-end justify-between text-[12px] font-semibold text-[#5A3E22]">
          <span>
            Бонусная карта
            <br />
            «Балирай»
          </span>
          <b className="text-[14px] text-white [text-shadow:0_1px_2px_rgba(150,80,10,0.35)]">
            С Новым годом!
          </b>
        </div>
      </div>
    </div>
  );
}
