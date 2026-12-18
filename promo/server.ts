import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import 'dotenv/config';
import express, {type NextFunction, type Request, type Response} from 'express';
import multer, {MulterError} from 'multer';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT) || 3000;
const IS_PROD = process.env.NODE_ENV === 'production';
const PROMO_END_RAW = process.env.PROMO_END || '2026-12-31T23:59:59+04:00';
const MAX_FILE_BYTES = 10 * 1024 * 1024;
const RATE_WINDOW_MS = 15 * 60 * 1000;
const RATE_MAX_REQUESTS = 10;

const ipBuckets = new Map<string, number[]>();
const submittedPhoneHashes = new Map<string, number>();

const upload = multer({
  storage: multer.memoryStorage(),
  limits: {
    fileSize: MAX_FILE_BYTES,
    files: 1,
    fields: 10,
    fieldSize: 2048,
  },
});

function getPromoEndMs(): number {
  const parsed = Date.parse(PROMO_END_RAW);
  if (Number.isNaN(parsed)) {
    return Date.parse('2026-12-31T23:59:59+04:00');
  }
  return parsed;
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

  if (ipBuckets.size > 500) {
    for (const [key, timestamps] of ipBuckets.entries()) {
      const kept = timestamps.filter((ts) => now - ts < RATE_WINDOW_MS);
      if (kept.length === 0) ipBuckets.delete(key);
      else ipBuckets.set(key, kept);
    }
  }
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

function detectImageType(buffer: Buffer): {mime: string; ext: string} | null {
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
    buffer.subarray(0, 4).toString('ascii') === 'RIFF' &&
    buffer.subarray(8, 12).toString('ascii') === 'WEBP'
  ) {
    return {mime: 'image/webp', ext: 'webp'};
  }
  // GIF: GIF87a or GIF89a
  const gifHeader = buffer.subarray(0, 6).toString('ascii');
  if (gifHeader === 'GIF87a' || gifHeader === 'GIF89a') {
    return {mime: 'image/gif', ext: 'gif'};
  }

  return null;
}

function hashPhone(digits: string): string {
  return crypto.createHash('sha256').update(digits).digest('hex');
}

function getField(body: unknown, key: string): string {
  if (!body || typeof body !== 'object') return '';
  const value = (body as Record<string, unknown>)[key];
  return typeof value === 'string' ? value.trim() : '';
}

function buildClaimId(): string {
  return `BR-${crypto.randomBytes(3).toString('hex').toUpperCase()}`;
}

async function sendToTelegram(params: {
  botToken: string;
  chatId: string;
  photo: Buffer;
  mime: string;
  filename: string;
  caption: string;
}): Promise<{ok: boolean; description?: string}> {
  const formData = new FormData();
  formData.append('chat_id', params.chatId);
  formData.append('caption', params.caption);
  const blob = new Blob([new Uint8Array(params.photo)], {type: params.mime});
  formData.append('photo', blob, params.filename);

  const response = await fetch(`https://api.telegram.org/bot${params.botToken}/sendPhoto`, {
    method: 'POST',
    body: formData,
    signal: AbortSignal.timeout(15000),
  });

  const data = (await response.json().catch(() => null)) as {
    ok?: boolean;
    description?: string;
  } | null;

  if (!response.ok || !data?.ok) {
    return {
      ok: false,
      description: typeof data?.description === 'string' ? data.description : 'telegram_error',
    };
  }
  return {ok: true};
}

function runUpload(req: Request, res: Response, next: NextFunction): void {
  upload.single('receipt')(req, res, (err: unknown) => {
    if (!err) {
      next();
      return;
    }
    if (err instanceof MulterError) {
      if (err.code === 'LIMIT_FILE_SIZE') {
        res.status(400).json({
          ok: false,
          error: 'file_too_large',
          message: 'Фото чека слишком большое. Максимум — 10 МБ.',
        });
        return;
      }
      res.status(400).json({
        ok: false,
        error: 'upload_error',
        message: 'Не удалось загрузить фото чека. Выберите одно изображение.',
      });
      return;
    }
    res.status(400).json({
      ok: false,
      error: 'upload_error',
      message: 'Не удалось обработать загруженный файл.',
    });
  });
}

async function createServer() {
  const app = express();
  app.set('trust proxy', 1);
  app.disable('x-powered-by');

  app.use((_req, res, next) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    next();
  });

  app.get('/api/status', (_req, res) => {
    const botToken = process.env.TELEGRAM_BOT_TOKEN?.trim() ?? '';
    const chatId = process.env.TELEGRAM_CHAT_ID?.trim() ?? '';
    res.json({
      ok: true,
      promoOpen: Date.now() <= getPromoEndMs(),
      telegramConfigured: Boolean(botToken && chatId),
    });
  });

  app.post('/api/claim', runUpload, async (req: Request, res: Response) => {
    const clientIp = req.ip || req.socket.remoteAddress || 'unknown';
    if (isRateLimited(clientIp)) {
      res.status(429).json({
        ok: false,
        error: 'rate_limit',
        message: 'Слишком много попыток. Пожалуйста, подождите несколько минут.',
      });
      return;
    }

    if (Date.now() > getPromoEndMs()) {
      res.status(400).json({
        ok: false,
        error: 'promo_closed',
        message: 'Акция уже завершена.',
      });
      return;
    }

    // Honeypot field for bots.
    if (getField(req.body, 'website') !== '') {
      res.json({ok: true, claimId: 'OK'});
      return;
    }

    const name = getField(req.body, 'name').replace(/[\r\n\t]+/g, ' ');
    const phoneDigits = normalizeRussianPhone(getField(req.body, 'phone'));
    const visitDate = getField(req.body, 'visitDate');
    const agree = getField(req.body, 'agree');

    if (name.length < 2 || name.length > 60) {
      res.status(400).json({
        ok: false,
        error: 'invalid_name',
        message: 'Введите ваше имя (от 2 до 60 символов).',
      });
      return;
    }

    if (!phoneDigits) {
      res.status(400).json({
        ok: false,
        error: 'invalid_phone',
        message: 'Введите номер телефона полностью: +7 и 10 цифр.',
      });
      return;
    }

    if (!isValidVisitDate(visitDate)) {
      res.status(400).json({
        ok: false,
        error: 'invalid_date',
        message: 'Укажите корректную дату визита.',
      });
      return;
    }

    if (agree !== 'true') {
      res.status(400).json({
        ok: false,
        error: 'missing_consent',
        message: 'Подтвердите согласие на обработку данных и условия акции.',
      });
      return;
    }

    const file = req.file;
    if (!file || !file.buffer || file.buffer.length === 0) {
      res.status(400).json({
        ok: false,
        error: 'missing_receipt',
        message: 'Прикрепите фото чека заказа.',
      });
      return;
    }

    const detected = detectImageType(file.buffer);
    if (!detected) {
      res.status(400).json({
        ok: false,
        error: 'invalid_image',
        message: 'Поддерживаются только изображения JPG, PNG, WEBP или GIF.',
      });
      return;
    }

    const phoneKey = hashPhone(phoneDigits);
    if (submittedPhoneHashes.has(phoneKey)) {
      res.status(409).json({
        ok: false,
        error: 'duplicate',
        message:
          'Подарок на этот номер уже оформлен. Если это ошибка — подойдите к администратору.',
      });
      return;
    }

    const botToken = process.env.TELEGRAM_BOT_TOKEN?.trim() ?? '';
    const chatId = process.env.TELEGRAM_CHAT_ID?.trim() ?? '';
    if (!botToken || !chatId) {
      res.status(503).json({
        ok: false,
        error: 'not_configured',
        message:
          'Отправка заявок в Telegram ещё не настроена. Добавьте TELEGRAM_BOT_TOKEN и TELEGRAM_CHAT_ID в настройках.',
      });
      return;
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

    const lines = [
      'Новая заявка — Балирай (2000 бонусов)',
      '',
      `Имя: ${name}`,
      `Телефон: ${formattedPhone}`,
      `Дата визита: ${formatDateRu(visitDate)}`,
      `Номер заявки: ${claimId}`,
      `Отправлено: ${sentAt} (Саратов)`,
      '',
      'Проверьте фото чека (сумма от 2000 ₽) и начислите бонусы.',
    ];

    try {
      const tgResult = await sendToTelegram({
        botToken,
        chatId,
        photo: file.buffer,
        mime: detected.mime,
        filename: `receipt-${claimId}.${detected.ext}`,
        caption: lines.join('\n'),
      });

      if (!tgResult.ok) {
        console.error('Telegram API rejected sendPhoto request:', tgResult.description);
        res.status(502).json({
          ok: false,
          error: 'telegram_failed',
          message:
            'Не удалось передать заявку в Telegram. Проверьте, что бот добавлен в группу и имеет право отправлять фото.',
        });
        return;
      }

      submittedPhoneHashes.set(phoneKey, Date.now());
      res.json({ok: true, claimId});
    } catch {
      console.error('Network error while forwarding claim to Telegram');
      res.status(502).json({
        ok: false,
        error: 'telegram_unreachable',
        message: 'Не удалось связаться с Telegram. Попробуйте отправить заявку ещё раз через минуту.',
      });
    }
  });

  if (!IS_PROD) {
    const {createServer: createViteServer} = await import('vite');
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        hmr: false,
        ws: false,
      },
      appType: 'spa',
    });

    app.get('/@vite/client', async (_req, res, next) => {
      try {
        const result = await vite.transformRequest('/@vite/client');
        if (!result?.code) {
          next();
          return;
        }
        const code = result.code.replace(
          'transport.connect(createHMRHandler(handleMessage));',
          '/* HMR WebSocket disabled */'
        );
        res.setHeader('Content-Type', 'application/javascript; charset=utf-8');
        res.setHeader('Cache-Control', 'no-cache');
        res.send(code);
      } catch (err) {
        next(err);
      }
    });

    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    const indexHtml = path.join(distDir, 'index.html');
    app.use(express.static(distDir));
    app.get(/^(?!\/api(?:\/|$)).*/, (_req, res) => {
      if (fs.existsSync(indexHtml)) {
        res.sendFile(indexHtml);
      } else {
        res.status(404).send('Build not found');
      }
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Baliray server listening on port ${PORT}`);
  });
}

createServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
