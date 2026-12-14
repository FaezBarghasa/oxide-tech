// Configurable Omnichannel Dispatcher for Oxide-OS
// Supports Iranian SMS Gateways (Kavenegar / SMS.ir / Ghasedak) + Bale / Telegram / WhatsApp HTTPS Webhooks.
// Reads all secrets & endpoints strictly from server environment variables with SSRF protection.

export interface SmsDispatchResult {
  delivered: boolean;
  sandboxMode: boolean;
  providerMessage: string;
}

export type OmnichannelType = 'SMS' | 'BALE' | 'TELEGRAM' | 'WHATSAPP';

export interface OmnichannelDispatchResult {
  channel: OmnichannelType;
  delivered: boolean;
  sandboxMode: boolean;
  providerMessage: string;
}

export function isAllowedExternalHttpsUrl(rawUrl: string): boolean {
  try {
    const parsed = new URL(rawUrl);
    if (parsed.protocol !== 'https:') return false;
    const host = parsed.hostname.toLowerCase();
    if (
      host === 'localhost' ||
      host === '127.0.0.1' ||
      host === '::1' ||
      host.startsWith('10.') ||
      host.startsWith('192.168.') ||
      host.startsWith('169.254.') ||
      /^172\.(1[6-9]|2\d|3[0-1])\./.test(host)
    ) {
      return false;
    }
    return true;
  } catch {
    return false;
  }
}

export async function dispatchSmsOtp(
  phoneE164: string,
  otpCode: string,
  lang: 'fa' | 'en' = 'fa'
): Promise<SmsDispatchResult> {
  const providerUrl = process.env.SMS_PROVIDER_URL?.trim();
  const apiKey = process.env.SMS_API_KEY?.trim();
  const sender = process.env.SMS_SENDER?.trim() || 'OxideTech';

  const message =
    lang === 'fa'
      ? `کد تایید شماره موبایل اکسیدتک: ${otpCode} (اعتبار ۵ دقیقه)`
      : `Oxide Tech verification code: ${otpCode} (valid for 5 minutes)`;

  if (!providerUrl || !apiKey) {
    return {
      delivered: false,
      sandboxMode: true,
      providerMessage: 'SMS_PROVIDER_URL / SMS_API_KEY not configured; running in local verification sandbox.',
    };
  }

  if (!isAllowedExternalHttpsUrl(providerUrl)) {
    return {
      delivered: false,
      sandboxMode: true,
      providerMessage: 'Configured SMS_PROVIDER_URL is not a valid external HTTPS endpoint.',
    };
  }

  try {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 8000);
    const response = await fetch(providerUrl, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${apiKey}`,
        'X-API-Key': apiKey,
      },
      body: JSON.stringify({
        to: phoneE164,
        receptor: phoneE164,
        sender,
        message,
        token: otpCode,
      }),
      signal: controller.signal,
    });
    clearTimeout(timeout);

    if (!response.ok) {
      return {
        delivered: false,
        sandboxMode: false,
        providerMessage: `SMS provider returned HTTP ${response.status}`,
      };
    }

    return {
      delivered: true,
      sandboxMode: false,
      providerMessage: 'SMS dispatched via configured gateway.',
    };
  } catch (err) {
    return {
      delivered: false,
      sandboxMode: false,
      providerMessage: err instanceof Error ? err.message : 'SMS gateway network error',
    };
  }
}

export async function dispatchOmnichannelAlert(params: {
  channel: OmnichannelType;
  recipient: string;
  messageFa: string;
  messageEn: string;
  eventType: string;
}): Promise<OmnichannelDispatchResult> {
  const combinedMessage = `${params.messageFa}\n${params.messageEn}`;

  if (params.channel === 'SMS') {
    const providerUrl = process.env.SMS_PROVIDER_URL?.trim();
    const apiKey = process.env.SMS_API_KEY?.trim();
    const sender = process.env.SMS_SENDER?.trim() || 'OxideTech';
    if (!providerUrl || !apiKey) {
      return {
        channel: 'SMS',
        delivered: false,
        sandboxMode: true,
        providerMessage: 'SMS gateway running in sandbox mode (configure SMS_PROVIDER_URL & SMS_API_KEY).',
      };
    }
    if (!isAllowedExternalHttpsUrl(providerUrl)) {
      return {
        channel: 'SMS',
        delivered: false,
        sandboxMode: true,
        providerMessage: 'Blocked non-HTTPS or private SMS_PROVIDER_URL.',
      };
    }
    try {
      const controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), 8000);
      const res = await fetch(providerUrl, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${apiKey}`,
          'X-API-Key': apiKey,
        },
        body: JSON.stringify({
          to: params.recipient,
          receptor: params.recipient,
          sender,
          message: params.messageFa,
          eventType: params.eventType,
        }),
        signal: controller.signal,
      });
      clearTimeout(timeout);
      return {
        channel: 'SMS',
        delivered: res.ok,
        sandboxMode: false,
        providerMessage: res.ok ? 'Dispatched via SMS gateway.' : `SMS gateway HTTP ${res.status}`,
      };
    } catch (err) {
      return {
        channel: 'SMS',
        delivered: false,
        sandboxMode: false,
        providerMessage: err instanceof Error ? err.message : 'SMS dispatch error',
      };
    }
  }

  if (params.channel === 'TELEGRAM') {
    const botToken = process.env.TELEGRAM_BOT_TOKEN?.trim();
    const chatId = process.env.TELEGRAM_CHAT_ID?.trim() || params.recipient;
    if (!botToken || !chatId) {
      return {
        channel: 'TELEGRAM',
        delivered: false,
        sandboxMode: true,
        providerMessage: 'Telegram Bot sandbox (set TELEGRAM_BOT_TOKEN & TELEGRAM_CHAT_ID).',
      };
    }
    try {
      const controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), 8000);
      const res = await fetch(`https://api.telegram.org/bot${encodeURIComponent(botToken)}/sendMessage`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ chat_id: chatId, text: combinedMessage }),
        signal: controller.signal,
      });
      clearTimeout(timeout);
      return {
        channel: 'TELEGRAM',
        delivered: res.ok,
        sandboxMode: false,
        providerMessage: res.ok ? 'Dispatched via Telegram Bot API.' : `Telegram HTTP ${res.status}`,
      };
    } catch (err) {
      return {
        channel: 'TELEGRAM',
        delivered: false,
        sandboxMode: false,
        providerMessage: err instanceof Error ? err.message : 'Telegram network error',
      };
    }
  }

  const webhookUrl =
    params.channel === 'BALE'
      ? process.env.BALE_WEBHOOK_URL?.trim()
      : process.env.WHATSAPP_WEBHOOK_URL?.trim();

  if (!webhookUrl) {
    return {
      channel: params.channel,
      delivered: false,
      sandboxMode: true,
      providerMessage: `${params.channel} webhook sandbox (set ${params.channel}_WEBHOOK_URL).`,
    };
  }
  if (!isAllowedExternalHttpsUrl(webhookUrl)) {
    return {
      channel: params.channel,
      delivered: false,
      sandboxMode: true,
      providerMessage: `Blocked invalid ${params.channel}_WEBHOOK_URL (external HTTPS required).`,
    };
  }

  try {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 8000);
    const res = await fetch(webhookUrl, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        recipient: params.recipient,
        eventType: params.eventType,
        text: combinedMessage,
      }),
      signal: controller.signal,
    });
    clearTimeout(timeout);
    return {
      channel: params.channel,
      delivered: res.ok,
      sandboxMode: false,
      providerMessage: res.ok ? `Dispatched via ${params.channel} webhook.` : `${params.channel} HTTP ${res.status}`,
    };
  } catch (err) {
    return {
      channel: params.channel,
      delivered: false,
      sandboxMode: false,
      providerMessage: err instanceof Error ? err.message : `${params.channel} webhook error`,
    };
  }
}
