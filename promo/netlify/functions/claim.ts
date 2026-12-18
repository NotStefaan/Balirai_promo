import crypto from 'node:crypto';

export const config = {
  path: '/api/claim',
};

const PROMO_END_RAW = process.env.PROMO_END || '2026-12-31T23:59:59+04:00';
const MAX_FILE_BYTES = 10 * 1024 * 1024;
const RATE_WINDOW_MS = 15 * 60 * 1000;
const RATE_MAX_REQUESTS = 10;

const ipBuckets = new Map<string, number[]>();
const submittedPhoneHashes = new Map<string, number>();

function jsonResponse(body: Record<string, unknown>, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'X-Content-Type-Options': 'nosniff',
      'Cache-Control': 'no-store',
    },
  });
}

function getPromoEndMs(): number {
  const parsed = Date.parse(PROMO_END_RAW);
  if (Number.isNaN(parsed)) {
    return Date.parse('2026-12-31T23:59:59+04:00');
  }
  return parsed;
}

function getClientIp(req: Request): string {
  const netlifyIp = req.headers.get('x-nf-client-connection-ip')?.trim();
  if (netlifyIp) return netlifyIp;
  const forwarded = req.headers.get('x-forwarded-for')?.split(',')[0]?.trim();
  return forwarded || 'unknown';
}

function isRateLimited(ip: string): boolean {
  const now = Date.now();
  const prev = ipBuckets.get(ip) ?? [];
  const fresh = prev.filter((ts) => now - ts < RATE_WINDOW_MS);
  if (fresh.length >= RATE_MAX_REQUESTS) {
    ipBuckets.set(ip, fresh);
    return true;
  }
  fresh.push(now);
  ipBuckets.set(ip, fresh);
  return false;
}

function normalizeRussianPhone(raw: string): string | null {
  let digits = raw.replace(/\D/g, '');
  if (digits.length === 11 && digits.startsWith('8')) {
    digits = `7${digits.slice(1)}`;
  }
  if (!/^7\d{10}$/.test(digits)) {
    return null;
  }
  return digits;
}

function formatRussianPhone(digits: string): string {
  return `+7 (${digits.slice(1, 4)}) ${digits.slice(4, 7)}-${digits.slice(7, 9)}-${digits.slice(9, 11)}`;
}

function isValidVisitDate(raw: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(raw)) return false;
  const [yStr, mStr, dStr] = raw.split('-');
  const y = Number(yStr);
  const m = Number(mStr);
  const d = Number(dStr);
  const date = new Date(Date.UTC(y, m - 1, d));
  if (
    date.getUTCFullYear() !== y ||
    date.getUTCMonth() !== m - 1 ||
    date.getUTCDate() !== d
  ) {
    return false;
  }

  const todaySaratov = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Europe/Saratov',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(new Date());

  const [ty, tm, td] = todaySaratov.split('-').map(Number);
  const maxAllowed = Date.UTC(ty, tm - 1, td + 1);
  const minAllowed = Date.UTC(2026, 0, 1);
  const candidate = date.getTime();
  return candidate >= minAllowed && candidate <= maxAllowed;
}

function formatDateRu(isoDate: string): string {
  const [y, m, d] = isoDate.split('-');
  return `${d}.${m}.${y}`;
}

function detectImageType(buffer: Uint8Array): {mime: string; ext: string} | null {
  if (buffer.length < 12) return null;

  // JPEG: FF D8 FF
  if (buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff) {
    return {mime: 'image/jpeg', ext: 'jpg'};
  }
  // PNG: 89 50 4E 47 0D 0A 1A 0A
  if (
    buffer[0] === 0x89 &&
    buffer[1] === 0x50 &&
    buffer[2] === 0x4e &&
    buffer[3] === 0x47 &&
    buffer[4] === 0x0d &&
    buffer[5] === 0x0a &&
    buffer[6] === 0x1a &&
    buffer[7] === 0x0a
  ) {
    return {mime: 'image/png', ext: 'png'};
  }
  // WEBP: RIFF....WEBP
  if (
    buffer[0] === 0x52 &&
    buffer[1] === 0x49 &&
    buffer[2] === 0x46 &&
    buffer[3] === 0x46 &&
    buffer[8] === 0x57 &&
    buffer[9] === 0x45 &&
    buffer[10] === 0x42 &&
    buffer[11] === 0x50
  ) {
    return {mime: 'image/webp', ext: 'webp'};
  }
  // GIF: GIF87a or GIF89a
  if (
    buffer[0] === 0x47 &&
    buffer[1] === 0x49 &&
    buffer[2] === 0x46 &&
    buffer[3] === 0x38 &&
    (buffer[4] === 0x37 || buffer[4] === 0x39) &&
    buffer[5] === 0x61
  ) {
    return {mime: 'image/gif', ext: 'gif'};
  }

  return null;
}

function hashPhone(digits: string): string {
  return crypto.createHash('sha256').update(digits).digest('hex');
}

function getStringField(formData: FormData, key: string): string {
  const value = formData.get(key);
  return typeof value === 'string' ? value.trim() : '';
}

function buildClaimId(): string {
  return `BR-${crypto.randomBytes(3).toString('hex').toUpperCase()}`;
}

export default async function handler(req: Request): Promise<Response> {
  if (req.method !== 'POST') {
    return jsonResponse({ok: false, error: 'method_not_allowed', message: 'Метод не поддерживается.'}, 405);
  }

  if (isRateLimited(getClientIp(req))) {
    return jsonResponse(
      {
        ok: false,
        error: 'rate_limit',
        message: 'Слишком много попыток. Пожалуйста, подождите несколько минут.',
      },
      429
    );
  }

  if (Date.now() > getPromoEndMs()) {
    return jsonResponse(
      {
        ok: false,
        error: 'promo_closed',
        message: 'Акция уже завершена.',
      },
      400
    );
  }

  let formData: FormData;
  try {
    formData = await req.formData();
  } catch {
    return jsonResponse(
      {
        ok: false,
        error: 'invalid_form',
        message: 'Не удалось прочитать данные формы. Попробуйте ещё раз.',
      },
      400
    );
  }

  if (getStringField(formData, 'website') !== '') {
    return jsonResponse({ok: true, claimId: 'OK'});
  }

  const name = getStringField(formData, 'name').replace(/[\r\n\t]+/g, ' ');
  const phoneDigits = normalizeRussianPhone(getStringField(formData, 'phone'));
  const visitDate = getStringField(formData, 'visitDate');
  const agree = getStringField(formData, 'agree');

  if (name.length < 2 || name.length > 60) {
    return jsonResponse(
      {
        ok: false,
        error: 'invalid_name',
        message: 'Введите ваше имя (от 2 до 60 символов).',
      },
      400
    );
  }

  if (!phoneDigits) {
    return jsonResponse(
      {
        ok: false,
        error: 'invalid_phone',
        message: 'Введите номер телефона полностью: +7 и 10 цифр.',
      },
      400
    );
  }

  if (!isValidVisitDate(visitDate)) {
    return jsonResponse(
      {
        ok: false,
        error: 'invalid_date',
        message: 'Укажите корректную дату визита.',
      },
      400
    );
  }

  if (agree !== 'true') {
    return jsonResponse(
      {
        ok: false,
        error: 'missing_consent',
        message: 'Подтвердите согласие на обработку данных и условия акции.',
      },
      400
    );
  }

  const receiptValue = formData.get('receipt');
  if (!(receiptValue instanceof File) || receiptValue.size === 0) {
    return jsonResponse(
      {
        ok: false,
        error: 'missing_receipt',
        message: 'Прикрепите фото чека заказа.',
      },
      400
    );
  }

  if (receiptValue.size > MAX_FILE_BYTES) {
    return jsonResponse(
      {
        ok: false,
        error: 'file_too_large',
        message: 'Фото чека слишком большое. Максимум — 10 МБ.',
      },
      400
    );
  }

  const photoBytes = new Uint8Array(await receiptValue.arrayBuffer());
  const detected = detectImageType(photoBytes);
  if (!detected) {
    return jsonResponse(
      {
        ok: false,
        error: 'invalid_image',
        message: 'Поддерживаются только изображения JPG, PNG, WEBP или GIF.',
      },
      400
    );
  }

  const phoneKey = hashPhone(phoneDigits);
  if (submittedPhoneHashes.has(phoneKey)) {
    return jsonResponse(
      {
        ok: false,
        error: 'duplicate',
        message:
          'Подарок на этот номер уже оформлен. Если это ошибка — подойдите к администратору.',
      },
      409
    );
  }

  const botToken = process.env.TELEGRAM_BOT_TOKEN?.trim() ?? '';
  const chatId = process.env.TELEGRAM_CHAT_ID?.trim() ?? '';
  if (!botToken || !chatId) {
    return jsonResponse(
      {
        ok: false,
        error: 'not_configured',
        message:
          'Отправка заявок в Telegram ещё не настроена. Добавьте TELEGRAM_BOT_TOKEN и TELEGRAM_CHAT_ID в настройках Netlify.',
      },
      503
    );
  }

  const claimId = buildClaimId();
  const formattedPhone = formatRussianPhone(phoneDigits);
  const sentAt = new Intl.DateTimeFormat('ru-RU', {
    timeZone: 'Europe/Saratov',
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  }).format(new Date());

  const caption = [
    'Новая заявка — Балирай (2000 бонусов)',
    '',
    `Имя: ${name}`,
    `Телефон: ${formattedPhone}`,
    `Дата визита: ${formatDateRu(visitDate)}`,
    `Номер заявки: ${claimId}`,
    `Отправлено: ${sentAt} (Саратов)`,
    '',
    'Проверьте фото чека (сумма от 2000 ₽) и начислите бонусы.',
  ].join('\n');

  const tgFormData = new FormData();
  tgFormData.append('chat_id', chatId);
  tgFormData.append('caption', caption);
  tgFormData.append(
    'photo',
    new Blob([photoBytes], {type: detected.mime}),
    `receipt-${claimId}.${detected.ext}`
  );

  try {
    const tgResponse = await fetch(`https://api.telegram.org/bot${botToken}/sendPhoto`, {
      method: 'POST',
      body: tgFormData,
      signal: AbortSignal.timeout(15000),
    });

    const tgData = (await tgResponse.json().catch(() => null)) as {
      ok?: boolean;
      description?: string;
    } | null;

    if (!tgResponse.ok || !tgData?.ok) {
      console.error('Telegram API rejected sendPhoto request:', tgData?.description ?? 'unknown');
      return jsonResponse(
        {
          ok: false,
          error: 'telegram_failed',
          message:
            'Не удалось передать заявку в Telegram. Проверьте, что бот добавлен в группу и имеет право отправлять фото.',
        },
        502
      );
    }

    submittedPhoneHashes.set(phoneKey, Date.now());
    return jsonResponse({ok: true, claimId});
  } catch {
    console.error('Network error while forwarding claim to Telegram');
    return jsonResponse(
      {
        ok: false,
        error: 'telegram_unreachable',
        message: 'Не удалось связаться с Telegram. Попробуйте отправить заявку ещё раз через минуту.',
      },
      502
    );
  }
}
