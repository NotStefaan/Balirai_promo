export const config = {
  path: '/api/status',
};

const PROMO_END_RAW = process.env.PROMO_END || '2026-12-31T23:59:59+04:00';

function getPromoEndMs(): number {
  const parsed = Date.parse(PROMO_END_RAW);
  if (Number.isNaN(parsed)) {
    return Date.parse('2026-12-31T23:59:59+04:00');
  }
  return parsed;
}

export default async function handler(req: Request): Promise<Response> {
  if (req.method !== 'GET') {
    return new Response(JSON.stringify({ok: false, error: 'method_not_allowed'}), {
      status: 405,
      headers: {'Content-Type': 'application/json; charset=utf-8'},
    });
  }

  const botToken = process.env.TELEGRAM_BOT_TOKEN?.trim() ?? '';
  const chatId = process.env.TELEGRAM_CHAT_ID?.trim() ?? '';

  return new Response(
    JSON.stringify({
      ok: true,
      promoOpen: Date.now() <= getPromoEndMs(),
      telegramConfigured: Boolean(botToken && chatId),
    }),
    {
      status: 200,
      headers: {
        'Content-Type': 'application/json; charset=utf-8',
        'X-Content-Type-Options': 'nosniff',
        'Cache-Control': 'no-store',
      },
    }
  );
}
