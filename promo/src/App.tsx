import {Camera, Check, Gift, RefreshCw, X} from 'lucide-react';
import {type ChangeEvent, type DragEvent, type FormEvent, useEffect, useRef, useState} from 'react';
import {ConfettiCanvas} from './components/ConfettiCanvas';
import {Garland} from './components/Garland';
import {BonusCoinIcon, GiftCard} from './components/GiftCard';
import {SnowCanvas} from './components/SnowCanvas';

const CONFIG = {
  promoEnd: '2026-12-31T23:59:59+04:00',
  siteUrl: 'https://example.com/',
  storageKey: 'balirayNY',
  maxFileBytes: 10 * 1024 * 1024,
  maxImageDimension: 1920,
};

interface SavedClaim {
  name: string;
  phone: string;
  visitDate?: string;
  claimId?: string;
}

interface FormErrors {
  name: boolean;
  phone: boolean;
  visitDate: boolean;
  receipt: boolean;
  agree: boolean;
}

function getTodaySaratovIso(): string {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Europe/Saratov',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(new Date());
}

function formatDateRu(isoDate: string): string {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(isoDate)) return isoDate;
  const [y, m, d] = isoDate.split('-');
  return `${d}.${m}.${y}`;
}

function formatPhone(raw: string): string {
  let d = raw.replace(/\D/g, '');
  if (d[0] === '8') d = `7${d.slice(1)}`;
  if (d[0] !== '7') d = `7${d}`;
  d = d.slice(0, 11);
  const p = d.slice(1);
  let out = '+7';
  if (p.length) out += ` (${p.slice(0, 3)}`;
  if (p.length >= 3) out += ')';
  if (p.length > 3) out += ` ${p.slice(3, 6)}`;
  if (p.length > 6) out += `-${p.slice(6, 8)}`;
  if (p.length > 8) out += `-${p.slice(8, 10)}`;
  return out;
}

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} Б`;
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} КБ`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} МБ`;
}

function loadSavedClaim(): SavedClaim | null {
  try {
    const raw = window.localStorage.getItem(CONFIG.storageKey);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<SavedClaim>;
    if (typeof parsed.name === 'string' && typeof parsed.phone === 'string') {
      return {
        name: parsed.name,
        phone: parsed.phone,
        visitDate: typeof parsed.visitDate === 'string' ? parsed.visitDate : undefined,
        claimId: typeof parsed.claimId === 'string' ? parsed.claimId : undefined,
      };
    }
  } catch {
    return null;
  }
  return null;
}

async function prepareReceiptFile(file: File): Promise<File> {
  const isTelegramSafeType =
    file.type === 'image/jpeg' || file.type === 'image/png' || file.type === 'image/webp';
  if (isTelegramSafeType && file.size <= 3.5 * 1024 * 1024) {
    return file;
  }

  return new Promise((resolve) => {
    const objectUrl = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      try {
        const scale = Math.min(
          1,
          CONFIG.maxImageDimension / Math.max(img.naturalWidth || 1, img.naturalHeight || 1)
        );
        const width = Math.max(1, Math.round(img.naturalWidth * scale));
        const height = Math.max(1, Math.round(img.naturalHeight * scale));
        const canvas = document.createElement('canvas');
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          URL.revokeObjectURL(objectUrl);
          resolve(file);
          return;
        }
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(0, 0, width, height);
        ctx.drawImage(img, 0, 0, width, height);
        canvas.toBlob(
          (blob) => {
            URL.revokeObjectURL(objectUrl);
            if (!blob || blob.size >= file.size && isTelegramSafeType) {
              resolve(file);
              return;
            }
            const nextFile = new File([blob], 'receipt.jpg', {type: 'image/jpeg'});
            resolve(nextFile);
          },
          'image/jpeg',
          0.86
        );
      } catch {
        URL.revokeObjectURL(objectUrl);
        resolve(file);
      }
    };
    img.onerror = () => {
      URL.revokeObjectURL(objectUrl);
      resolve(file);
    };
    img.src = objectUrl;
  });
}

const STEPS = [
  {
    n: '1',
    title: 'Закажите от 2000 ₽',
    text: 'Сохраните чек заказа в зале кафе «Балирай» на сумму от 2000 ₽ за один визит.',
  },
  {
    n: '2',
    title: 'Оставьте данные и чек',
    text: 'Укажите имя, телефон, дату визита и прикрепите чёткое фото чека заказа.',
  },
  {
    n: '3',
    title: 'Получите 2000 бонусов',
    text: 'Администратор проверит чек и начислит подарок на ваш бонусный счёт.',
  },
];

export default function App() {
  const todayIso = getTodaySaratovIso();

  const [logoBroken, setLogoBroken] = useState(false);
  const [savedClaim, setSavedClaim] = useState<SavedClaim | null>(() => loadSavedClaim());
  const [confettiKey, setConfettiKey] = useState(0);

  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [visitDate, setVisitDate] = useState(todayIso);
  const [website, setWebsite] = useState('');
  const [agree, setAgree] = useState(false);

  const [receiptFile, setReceiptFile] = useState<File | null>(null);
  const [receiptPreview, setReceiptPreview] = useState<string | null>(null);
  const [receiptErrorText, setReceiptErrorText] = useState('');
  const [isDragging, setIsDragging] = useState(false);
  const [preparingPhoto, setPreparingPhoto] = useState(false);

  const [errors, setErrors] = useState<FormErrors>({
    name: false,
    phone: false,
    visitDate: false,
    receipt: false,
    agree: false,
  });
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState('');

  const formCardRef = useRef<HTMLDivElement>(null);
  const nameRef = useRef<HTMLInputElement>(null);
  const phoneRef = useRef<HTMLInputElement>(null);
  const dateRef = useRef<HTMLInputElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const receiptZoneRef = useRef<HTMLDivElement>(null);
  const agreeRef = useRef<HTMLLabelElement>(null);

  const promoEndDate = new Date(CONFIG.promoEnd);
  const isClosed = Date.now() > promoEndDate.getTime();
  const endDateLabel = promoEndDate.toLocaleDateString('ru-RU', {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
    timeZone: 'Europe/Saratov',
  });
  const endDateShort = promoEndDate.toLocaleDateString('ru-RU', {
    day: 'numeric',
    month: 'long',
    timeZone: 'Europe/Saratov',
  });

  useEffect(() => {
    return () => {
      if (receiptPreview) URL.revokeObjectURL(receiptPreview);
    };
  }, [receiptPreview]);

  useEffect(() => {
    const items = Array.from(document.querySelectorAll<HTMLElement>('.rv'));
    if (!items.length) return;

    const io = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (entry.isIntersecting) {
            entry.target.classList.add('in');
            io.unobserve(entry.target);
          }
        }
      },
      {threshold: 0.12}
    );

    items.forEach((el, index) => {
      el.style.transitionDelay = `${(index % 4) * 65}ms`;
      io.observe(el);
    });

    return () => io.disconnect();
  }, []);

  const handlePhoneChange = (value: string, inputType?: string) => {
    setErrors((prev) => ({...prev, phone: false}));
    if (inputType?.startsWith('delete') && value.replace(/\D/g, '').length <= 1) {
      setPhone('');
      return;
    }
    setPhone(value ? formatPhone(value) : '');
  };

  const applyReceiptFile = async (rawFile: File | undefined) => {
    if (!rawFile) return;

    if (!rawFile.type.startsWith('image/')) {
      setErrors((prev) => ({...prev, receipt: true}));
      setReceiptErrorText('Пожалуйста, выберите фотографию (JPG, PNG, WEBP или GIF).');
      return;
    }

    setPreparingPhoto(true);
    setReceiptErrorText('');
    setErrors((prev) => ({...prev, receipt: false}));

    const processed = await prepareReceiptFile(rawFile);

    if (processed.size > CONFIG.maxFileBytes) {
      setPreparingPhoto(false);
      setErrors((prev) => ({...prev, receipt: true}));
      setReceiptErrorText('Фото слишком большое даже после сжатия. Выберите снимок до 10 МБ.');
      return;
    }

    if (receiptPreview) URL.revokeObjectURL(receiptPreview);
    const nextPreview = URL.createObjectURL(processed);
    setReceiptFile(processed);
    setReceiptPreview(nextPreview);
    setPreparingPhoto(false);
  };

  const handleFileInput = (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    void applyReceiptFile(file);
    e.target.value = '';
  };

  const handleDrop = (e: DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setIsDragging(false);
    const file = e.dataTransfer.files?.[0];
    void applyReceiptFile(file);
  };

  const handleClearReceipt = () => {
    if (receiptPreview) URL.revokeObjectURL(receiptPreview);
    setReceiptFile(null);
    setReceiptPreview(null);
    setReceiptErrorText('');
  };

  const handleSubmit = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    setSubmitError('');

    const trimmedName = name.trim();
    const digits = phone.replace(/\D/g, '');
    const isDateValid = /^\d{4}-\d{2}-\d{2}$/.test(visitDate);

    const nextErrors: FormErrors = {
      name: trimmedName.length < 2,
      phone: digits.length !== 11,
      visitDate: !isDateValid,
      receipt: !receiptFile,
      agree: !agree,
    };

    if (!receiptFile) {
      setReceiptErrorText('Прикрепите фото чека заказа, чтобы администратор мог его проверить.');
    }

    setErrors(nextErrors);

    if (
      nextErrors.name ||
      nextErrors.phone ||
      nextErrors.visitDate ||
      nextErrors.receipt ||
      nextErrors.agree
    ) {
      const target = nextErrors.name
        ? nameRef.current
        : nextErrors.phone
          ? phoneRef.current
          : nextErrors.visitDate
            ? dateRef.current
            : nextErrors.receipt
              ? receiptZoneRef.current
              : agreeRef.current;
      target?.scrollIntoView({behavior: 'smooth', block: 'center'});
      if (nextErrors.name) nameRef.current?.focus({preventScroll: true});
      else if (nextErrors.phone) phoneRef.current?.focus({preventScroll: true});
      else if (nextErrors.visitDate) dateRef.current?.focus({preventScroll: true});
      return;
    }

    setSubmitting(true);
    try {
      const formData = new FormData();
      formData.append('name', trimmedName);
      formData.append('phone', phone);
      formData.append('visitDate', visitDate);
      formData.append('website', website);
      formData.append('agree', String(agree));
      if (receiptFile) {
        formData.append('receipt', receiptFile);
      }

      const response = await fetch('/api/claim', {
        method: 'POST',
        body: formData,
      });

      const data = (await response.json().catch(() => null)) as {
        ok?: boolean;
        claimId?: string;
        message?: string;
      } | null;

      if (!response.ok || !data?.ok) {
        throw new Error(
          data?.message ||
            'Не удалось отправить заявку. Попробуйте ещё раз или подойдите к администратору.'
        );
      }

      const claim: SavedClaim = {
        name: trimmedName,
        phone,
        visitDate,
        claimId: data.claimId,
      };
      try {
        window.localStorage.setItem(CONFIG.storageKey, JSON.stringify(claim));
      } catch {
        // Ignore storage quota or privacy-mode errors.
      }
      setSavedClaim(claim);
      handleClearReceipt();
      setConfettiKey((k) => k + 1);
      window.setTimeout(() => {
        formCardRef.current?.scrollIntoView({behavior: 'smooth', block: 'center'});
      }, 40);
    } catch (err) {
      setSubmitError(
        err instanceof Error
          ? err.message
          : 'Ошибка сети. Проверьте интернет и попробуйте ещё раз.'
      );
    } finally {
      setSubmitting(false);
    }
  };

  const handleReset = () => {
    try {
      window.localStorage.removeItem(CONFIG.storageKey);
    } catch {
      // Ignore storage errors.
    }
    setSavedClaim(null);
    setSubmitError('');
    setName('');
    setPhone('');
    setVisitDate(todayIso);
    setAgree(false);
    handleClearReceipt();
  };

  return (
    <div className="min-h-screen bg-white text-ink">
      <header className="hero-bg relative overflow-hidden pb-14" id="top">
        <Garland />
        <SnowCanvas />

        <div className="relative z-5 mx-auto flex max-w-[1120px] items-center justify-between px-5 pt-[calc(env(safe-area-inset-top)+18px)] pb-1.5">
          <a className="flex items-center gap-2.5 no-underline" href="#top" aria-label="Балирай">
            <div className="relative h-[82px] w-[92px] shrink-0">
              {logoBroken ? (
                <div className="logo-fallback-blob font-display grid h-full w-full place-items-center text-[9.5px] leading-none font-extrabold tracking-[0.02em] text-terracotta">
                  БАЛИРАЙ
                </div>
              ) : (
                <img
                  src="/assets/aistudio/logo_5d2ded90.png"
                  alt="Балирай"
                  referrerPolicy="no-referrer"
                  className="h-full w-full object-contain"
                  onError={() => setLogoBroken(true)}
                />
              )}
            </div>
          </a>

          <a
            href="tel:+79371426464"
            className="hidden shrink-0 border-b border-terracotta/30 pb-0.5 text-[14px] font-bold whitespace-nowrap text-ink tabular-nums transition-colors duration-150 hover:border-terracotta hover:text-terracotta sm:inline-block"
          >
            8 (937) 142-64-64
          </a>
        </div>

        <div className="relative z-2 mx-auto grid max-w-[1120px] grid-cols-1 items-center gap-2 px-5 pt-[34px] md:grid-cols-[1.1fr_0.9fr] md:gap-10 md:pt-[30px]">
          <div>
            <div className="inline-flex items-center gap-3 text-[13px] font-semibold tracking-[0.02em] text-terracotta-dark">
              <span className="h-px w-8 bg-terracotta/55" aria-hidden="true" />
              <span>Новогодняя акция</span>
              <span className="text-[#C8B49E]" aria-hidden="true">
                ·
              </span>
              <span className="font-medium text-[#756555]">до {endDateShort}</span>
            </div>

            <h1 className="font-display mt-4 text-[clamp(30px,5.2vw,54px)] leading-[1.08] font-extrabold tracking-[-0.02em] [text-wrap:balance] text-ink tabular-nums">
              Поздравляем!
              <br />
              Дарим <em className="not-italic whitespace-nowrap text-terracotta">2000&nbsp;₽</em> на ваш бонусный счёт
            </h1>

            <p className="mt-[18px] max-w-[520px] text-[clamp(16px,2.2vw,19px)] leading-[1.55] text-[#5A4B3D]">
              В качестве новогоднего подарка от кафе «Балирай» —{' '}
              <b className="font-bold text-ink tabular-nums">2000 бонусов</b> за заказ от{' '}
              <span className="tabular-nums">2000 ₽</span>. Укажите телефон, дату визита и
              прикрепите фото чека — администратор проверит его и начислит бонусы.
            </p>

            <div className="mt-[26px] flex flex-wrap items-center gap-3">
              <a
                href="#claim"
                className="btn-warm inline-flex min-h-[56px] w-full shrink-0 items-center justify-center gap-2.5 rounded-2xl px-[30px] text-[17px] font-extrabold whitespace-nowrap no-underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-terracotta sm:w-auto"
              >
                <Gift className="h-[19px] w-[19px] shrink-0" strokeWidth={2.2} aria-hidden="true" />
                <span>Получить подарок</span>
              </a>
              <span className="text-[13px] text-muted">Займёт меньше минуты</span>
            </div>
          </div>

          <GiftCard />
        </div>
      </header>

      <main>
        <section className="mx-auto max-w-[1120px] px-5 pt-14">
          <h2 className="rv font-display text-center text-[clamp(22px,3.6vw,34px)] leading-[1.15] font-bold tracking-[-0.015em] [text-wrap:balance]">
            Как получить подарок
          </h2>
          <p className="rv mx-auto mt-2.5 max-w-[560px] text-center text-muted">
            Три простых шага — и заявка сразу уходит на проверку персоналу
          </p>

          <div className="mt-9 grid grid-cols-1 gap-[18px] md:grid-cols-3">
            {STEPS.map((step) => (
              <div
                key={step.n}
                className="rv relative rounded-[20px] border border-line bg-white px-6 py-[26px] shadow-[0_10px_30px_-18px_rgba(120,80,30,0.35)]"
              >
                <div className="font-display grid h-11 w-11 place-items-center rounded-[14px] bg-peach text-[18px] font-extrabold text-terracotta-dark tabular-nums">
                  {step.n}
                </div>
                <h3 className="mt-4 text-[18px] font-extrabold text-ink">{step.title}</h3>
                <p className="mt-1.5 text-[15px] text-[#6C5D4E]">{step.text}</p>
              </div>
            ))}
          </div>
        </section>

        <section className="scroll-mt-2.5 pt-[72px] pb-10" id="claim">
          <div className="mx-auto max-w-[1120px] px-5">
            <h2 className="rv font-display text-center text-[clamp(22px,3.6vw,34px)] leading-[1.15] font-bold tracking-[-0.015em] [text-wrap:balance]">
              Заберите свой подарок
            </h2>
            <p className="rv mx-auto mt-2.5 max-w-[560px] text-center text-muted">
              Заполните форму и прикрепите фото чека — данные сразу поступят администратору
            </p>

            <div
              ref={formCardRef}
              className="rv form-card-frame relative mx-auto mt-8 max-w-[560px] rounded-[24px] border border-line bg-white px-5 py-[26px] shadow-[0_30px_60px_-30px_rgba(200,99,30,0.35)] sm:rounded-[28px] sm:px-7 sm:py-8"
            >
              {isClosed ? (
                <div className="py-2 text-center">
                  <h3 className="font-display text-[22px] font-extrabold text-ink">
                    Акция завершена
                  </h3>
                  <p className="mt-2.5 text-[#5A4B3D]">
                    Спасибо, что были с нами! Следите за новыми акциями в нашем Telegram и
                    ВКонтакте.
                  </p>
                </div>
              ) : savedClaim ? (
                <div className="pt-3 pb-1 text-center" aria-live="polite">
                  <div className="tick-pop mx-auto mb-[18px] grid h-[84px] w-[84px] place-items-center rounded-full bg-gradient-to-b from-[#F7C98A] to-peach-dark shadow-[0_14px_30px_rgba(233,160,70,0.5)]">
                    <Check className="h-10 w-10 text-[#5A2C08]" strokeWidth={3} />
                  </div>
                  <h3 className="font-display text-[24px] leading-[1.2] font-extrabold text-ink">
                    Поздравляем, {savedClaim.name}!
                  </h3>
                  <p className="mt-2.5 text-[#5A4B3D]">
                    Заявка и фото чека отправлены на проверку. После подтверждения начислим подарок
                    на номер <b className="font-bold text-ink tabular-nums">{savedClaim.phone}</b>
                    {savedClaim.visitDate ? (
                      <>
                        {' '}
                        (визит{' '}
                        <span className="font-semibold text-ink tabular-nums">
                          {formatDateRu(savedClaim.visitDate)}
                        </span>
                        )
                      </>
                    ) : null}
                    .
                  </p>
                  {savedClaim.claimId && (
                    <p className="mt-2 text-[13px] font-medium text-muted tabular-nums">
                      Номер заявки: {savedClaim.claimId}
                    </p>
                  )}
                  <div className="font-display mx-auto mt-[18px] inline-flex items-center gap-2.5 rounded-2xl border border-line bg-cream px-[22px] py-3 text-[26px] font-extrabold text-terracotta tabular-nums">
                    <span>+2000</span>
                    <BonusCoinIcon className="h-[30px] w-[30px]" stroke="#C8631E" strokeWidth={3.5} />
                  </div>
                  <p className="mt-4 text-[14px] text-muted">
                    Обычно проверка занимает до одного рабочего дня. Хорошего праздника и приятного
                    аппетита!
                  </p>
                  <button
                    type="button"
                    onClick={handleReset}
                    className="mt-5 cursor-pointer border-b border-[#D9C8B2] pb-0.5 text-[13px] font-semibold text-muted transition-colors hover:border-terracotta hover:text-terracotta"
                  >
                    Отправить другую заявку
                  </button>
                </div>
              ) : (
                <div>
                  <form onSubmit={handleSubmit} noValidate autoComplete="on">
                    <div className="mb-4">
                      <label htmlFor="name" className="mb-1.5 block text-[15px] font-bold text-ink">
                        Ваше имя
                      </label>
                      <input
                        ref={nameRef}
                        id="name"
                        name="name"
                        type="text"
                        value={name}
                        onChange={(e) => {
                          setName(e.target.value);
                          setErrors((prev) => ({...prev, name: false}));
                        }}
                        placeholder="Как вас зовут"
                        autoComplete="given-name"
                        maxLength={60}
                        enterKeyHint="next"
                        className={`h-14 w-full rounded-[14px] border-[1.5px] bg-white px-[18px] text-[17px] transition-[border-color,box-shadow] duration-150 outline-none placeholder:text-[#B9AC9E] ${
                          errors.name
                            ? 'border-danger shadow-[0_0_0_4px_rgba(217,58,43,0.1)]'
                            : 'border-line focus:border-peach-dark focus:shadow-[0_0_0_4px_rgba(240,178,94,0.25)]'
                        }`}
                      />
                      {errors.name && (
                        <div className="mt-1.5 text-[13px] text-danger">Введите имя</div>
                      )}
                    </div>

                    <div className="mb-4">
                      <label
                        htmlFor="phone"
                        className="mb-1.5 block text-[15px] font-bold text-ink"
                      >
                        Номер телефона
                      </label>
                      <input
                        ref={phoneRef}
                        id="phone"
                        name="phone"
                        type="tel"
                        inputMode="tel"
                        value={phone}
                        onChange={(e) =>
                          handlePhoneChange(
                            e.target.value,
                            (e.nativeEvent as InputEvent).inputType
                          )
                        }
                        onFocus={() => {
                          if (!phone) setPhone('+7 (');
                        }}
                        onBlur={() => {
                          if (phone.replace(/\D/g, '').length <= 1) setPhone('');
                        }}
                        placeholder="+7 (___) ___-__-__"
                        autoComplete="tel"
                        enterKeyHint="next"
                        className={`h-14 w-full rounded-[14px] border-[1.5px] bg-white px-[18px] text-[17px] tabular-nums transition-[border-color,box-shadow] duration-150 outline-none placeholder:text-[#B9AC9E] ${
                          errors.phone
                            ? 'border-danger shadow-[0_0_0_4px_rgba(217,58,43,0.1)]'
                            : 'border-line focus:border-peach-dark focus:shadow-[0_0_0_4px_rgba(240,178,94,0.25)]'
                        }`}
                      />
                      <div className="mt-1.5 text-[13px] text-muted">
                        Тот, что указан в личном кабинете на сайте «Балирай»
                      </div>
                      {errors.phone && (
                        <div className="mt-1.5 text-[13px] text-danger">
                          Введите номер полностью: +7 и 10 цифр
                        </div>
                      )}
                    </div>

                    <div className="mb-4">
                      <label
                        htmlFor="visitDate"
                        className="mb-1.5 block text-[15px] font-bold text-ink"
                      >
                        Дата визита
                      </label>
                      <input
                        ref={dateRef}
                        id="visitDate"
                        name="visitDate"
                        type="date"
                        min="2026-01-01"
                        max={todayIso}
                        value={visitDate}
                        onChange={(e) => {
                          setVisitDate(e.target.value);
                          setErrors((prev) => ({...prev, visitDate: false}));
                        }}
                        className={`h-14 w-full rounded-[14px] border-[1.5px] bg-white px-[18px] text-[17px] tabular-nums transition-[border-color,box-shadow] duration-150 outline-none ${
                          errors.visitDate
                            ? 'border-danger shadow-[0_0_0_4px_rgba(217,58,43,0.1)]'
                            : 'border-line focus:border-peach-dark focus:shadow-[0_0_0_4px_rgba(240,178,94,0.25)]'
                        }`}
                      />
                      {errors.visitDate && (
                        <div className="mt-1.5 text-[13px] text-danger">Выберите дату визита</div>
                      )}
                    </div>

                    <div className="mb-5" ref={receiptZoneRef}>
                      <div className="mb-1.5 flex items-baseline justify-between gap-2">
                        <label
                          htmlFor="receipt"
                          className="block text-[15px] font-bold text-ink"
                        >
                          Фото чека заказа
                        </label>
                        <span className="text-[12.5px] text-muted">до 10 МБ</span>
                      </div>

                      <input
                        ref={fileInputRef}
                        id="receipt"
                        name="receipt"
                        type="file"
                        accept="image/*"
                        onChange={handleFileInput}
                        className="sr-only"
                      />

                      {receiptPreview && receiptFile ? (
                        <div className="flex items-center gap-3.5 rounded-[16px] border border-line bg-cream/60 p-3">
                          <img
                            src={receiptPreview}
                            alt="Предпросмотр фото чека"
                            className="h-[72px] w-[72px] shrink-0 rounded-xl border border-line bg-white object-cover"
                          />
                          <div className="min-w-0 flex-1">
                            <div className="truncate text-[14px] font-bold text-ink">
                              Фото чека прикреплено
                            </div>
                            <div className="mt-0.5 text-[12.5px] text-muted tabular-nums">
                              {formatBytes(receiptFile.size)}
                            </div>
                            <div className="mt-2 flex items-center gap-3">
                              <button
                                type="button"
                                onClick={() => fileInputRef.current?.click()}
                                className="inline-flex cursor-pointer items-center gap-1.5 text-[13px] font-bold text-terracotta transition-colors hover:text-terracotta-dark"
                              >
                                <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
                                <span>Заменить</span>
                              </button>
                              <button
                                type="button"
                                onClick={handleClearReceipt}
                                className="inline-flex cursor-pointer items-center gap-1 text-[13px] font-semibold text-muted transition-colors hover:text-danger"
                              >
                                <X className="h-3.5 w-3.5" aria-hidden="true" />
                                <span>Удалить</span>
                              </button>
                            </div>
                          </div>
                        </div>
                      ) : (
                        <div
                          role="button"
                          tabIndex={0}
                          onClick={() => fileInputRef.current?.click()}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter' || e.key === ' ') {
                              e.preventDefault();
                              fileInputRef.current?.click();
                            }
                          }}
                          onDragOver={(e) => {
                            e.preventDefault();
                            setIsDragging(true);
                          }}
                          onDragLeave={() => setIsDragging(false)}
                          onDrop={handleDrop}
                          className={`flex cursor-pointer flex-col items-center justify-center rounded-[16px] border-[1.5px] border-dashed px-4 py-6 text-center transition-colors duration-150 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-terracotta ${
                            errors.receipt
                              ? 'border-danger bg-[#FFF8F7]'
                              : isDragging
                                ? 'border-terracotta bg-cream'
                                : 'border-[#D9C8B2] bg-[#FFFDF9] hover:border-peach-dark hover:bg-cream/70'
                          }`}
                        >
                          <div className="mb-2.5 grid h-11 w-11 place-items-center rounded-xl bg-peach/65 text-terracotta-dark">
                            <Camera className="h-5 w-5" strokeWidth={2.2} aria-hidden="true" />
                          </div>
                          <div className="text-[15px] font-bold text-ink">
                            {preparingPhoto
                              ? 'Подготавливаем фото…'
                              : 'Сфотографируйте или выберите чек'}
                          </div>
                          <div className="mt-1 text-[13px] text-muted">
                            На снимке должны быть видны дата и сумма от 2000 ₽
                          </div>
                        </div>
                      )}

                      {errors.receipt && receiptErrorText && (
                        <div className="mt-1.5 text-[13px] text-danger">{receiptErrorText}</div>
                      )}
                    </div>

                    <input
                      type="text"
                      name="website"
                      value={website}
                      onChange={(e) => setWebsite(e.target.value)}
                      tabIndex={-1}
                      autoComplete="off"
                      aria-hidden="true"
                      className="pointer-events-none absolute -left-[9999px] h-0 w-0 opacity-0"
                    />

                    <label
                      ref={agreeRef}
                      htmlFor="agree"
                      className={`mt-1.5 mb-5 flex cursor-pointer items-start gap-3 text-[13.5px] ${
                        errors.agree ? 'text-danger' : 'text-[#6C5D4E]'
                      }`}
                    >
                      <input
                        id="agree"
                        type="checkbox"
                        checked={agree}
                        onChange={(e) => {
                          setAgree(e.target.checked);
                          setErrors((prev) => ({...prev, agree: false}));
                        }}
                        className={`mt-0.5 grid h-6 w-6 shrink-0 cursor-pointer appearance-none place-items-center rounded-lg border-[1.5px] bg-white transition-colors duration-150 checked:border-peach-dark checked:bg-peach-dark checked:after:h-[11px] checked:after:w-[6px] checked:after:-translate-x-px checked:after:-translate-y-px checked:after:rotate-45 checked:after:border-r-[2.5px] checked:after:border-b-[2.5px] checked:after:border-[#5A2C08] checked:after:content-[''] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-terracotta ${
                          errors.agree ? 'border-danger' : 'border-[#D9C8B2]'
                        }`}
                      />
                      <span>
                        Согласен(на) на обработку персональных данных и с{' '}
                        <a
                          href="#terms"
                          className="underline decoration-current/40 underline-offset-2 hover:text-terracotta"
                        >
                          условиями акции
                        </a>
                      </span>
                    </label>

                    <button
                      type="submit"
                      disabled={submitting || preparingPhoto}
                      className="btn-warm inline-flex min-h-[56px] w-full cursor-pointer items-center justify-center rounded-2xl px-[30px] text-[17px] font-extrabold whitespace-nowrap focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-terracotta"
                    >
                      {submitting ? 'Отправляем заявку…' : 'Получить 2000 бонусов'}
                    </button>

                    {submitError && (
                      <div
                        role="alert"
                        className="mt-3.5 rounded-xl bg-[#FDECEA] px-3.5 py-3 text-[14px] font-semibold text-[#9B2417]"
                      >
                        {submitError}
                      </div>
                    )}
                  </form>

                  <div className="mt-[18px] rounded-[14px] border border-dashed border-peach-dark bg-cream px-4 py-3.5 text-[14px] text-[#5A4B3D]">
                    Ещё нет личного кабинета? Зарегистрируйтесь на сайте по этому же номеру —{' '}
                    <a
                      href={CONFIG.siteUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="font-bold text-terracotta underline decoration-terracotta/40 underline-offset-2 hover:decoration-terracotta"
                    >
                      перейти на сайт
                    </a>
                    . Бонусы начислим после регистрации.
                  </div>
                </div>
              )}
            </div>
          </div>
        </section>

        <section className="pt-[30px] pb-[70px]" id="terms">
          <div className="mx-auto max-w-[1120px] px-5">
            <div className="rv mx-auto max-w-[760px] rounded-[20px] border border-line bg-cream p-7">
              <h3 className="font-display mb-3.5 text-[20px] font-bold text-ink">Условия акции</h3>
              <ul className="grid list-none gap-2.5">
                <li className="flex gap-3 text-[15px] text-[#5A4B3D] before:mt-[9px] before:h-2 before:w-2 before:shrink-0 before:rounded-full before:bg-amber before:content-['']">
                  <span>
                    Акция действует в кафе «Балирай» (пр-т Героев, 8) до{' '}
                    <b className="font-bold text-ink">{endDateLabel}</b> включительно.
                  </span>
                </li>
                <li className="flex gap-3 text-[15px] text-[#5A4B3D] before:mt-[9px] before:h-2 before:w-2 before:shrink-0 before:rounded-full before:bg-amber before:content-['']">
                  <span>
                    Подарок — <span className="tabular-nums">2000</span> бонусов при заказе в зале
                    на сумму от <span className="tabular-nums">2000 ₽</span> за один визит.
                  </span>
                </li>
                <li className="flex gap-3 text-[15px] text-[#5A4B3D] before:mt-[9px] before:h-2 before:w-2 before:shrink-0 before:rounded-full before:bg-amber before:content-['']">
                  <span>
                    Для начисления необходимо прикрепить чёткое фото чека с датой визита и суммой
                    заказа.
                  </span>
                </li>
                <li className="flex gap-3 text-[15px] text-[#5A4B3D] before:mt-[9px] before:h-2 before:w-2 before:shrink-0 before:rounded-full before:bg-amber before:content-['']">
                  <span>
                    Бонусы начисляются на бонусный счёт в личном кабинете, привязанном к указанному
                    номеру. <span className="tabular-nums">1 бонус = 1 ₽</span>.
                  </span>
                </li>
                <li className="flex gap-3 text-[15px] text-[#5A4B3D] before:mt-[9px] before:h-2 before:w-2 before:shrink-0 before:rounded-full before:bg-amber before:content-['']">
                  <span>Один подарок на одного гостя (один номер телефона) за время акции.</span>
                </li>
                <li className="flex gap-3 text-[15px] text-[#5A4B3D] before:mt-[9px] before:h-2 before:w-2 before:shrink-0 before:rounded-full before:bg-amber before:content-['']">
                  <span>
                    Персональные данные и фото чека используются только для проверки заказа и
                    начисления бонусов и не передаются третьим лицам.
                  </span>
                </li>
              </ul>
            </div>
          </div>
        </section>
      </main>

      <footer className="border-t border-line px-5 pt-7 pb-[calc(env(safe-area-inset-bottom)+28px)] text-center text-[14px] text-muted">
        <div className="mb-1.5 font-semibold text-ink">
          Кафе «Балирай» · пр-т Героев, 8 · 11:00–23:00
        </div>
        <div>
          <a
            href="tel:+79371426464"
            className="text-muted tabular-nums transition-colors hover:text-terracotta"
          >
            8 (937) 142-64-64
          </a>
        </div>
      </footer>

      <ConfettiCanvas burstKey={confettiKey} />
    </div>
  );
}
