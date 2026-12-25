// Configurable Omnichannel Dispatcher for Oxide-OS
// Supports Iranian SMS Gateways (Kavenegar / SMS.ir / Ghasedak) + Bale / Telegram / WhatsApp HTTPS Webhooks.
// Reads optional endpoints & secrets dynamically from Admin Dashboard settings (with server process.env fallback) and enforces SSRF protection.

import { getRuntimeIntegrationConfig } from './db/settings.repo.ts';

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
    if (parsed.username || parsed.password) return false;

    const rawHost = parsed.hostname.toLowerCase();
    const host = rawHost.startsWith('[') && rawHost.endsWith(']') ? rawHost.slice(1, -1) : rawHost;
    if (!host) return false;

    // Block localhost, internal suffixes, and cloud metadata domains
    if (
      host === 'localhost' ||
      host.endsWith('.localhost') ||
      host.endsWith('.local') ||
      host.endsWith('.internal') ||
      host === 'metadata.google.internal' ||
      host === 'metadata'
    ) {
      return false;
    }

    // Block numeric-only / hex / octal IPv4 obfuscations (e.g. 2130706433 or 0x7f000001)
    if (/^(0x[0-9a-f]+|\d+)$/i.test(host)) {
      return false;
    }

    // Block IPv4 loopback (127.0.0.0/8), unspecified (0.0.0.0/8), RFC1918 private,
    // link-local/cloud metadata (169.254.0.0/16), and CGNAT (100.64.0.0/10)
    const ipv4Match = host.match(/^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/);
    if (ipv4Match) {
      const a = Number(ipv4Match[1]);
      const b = Number(ipv4Match[2]);
      if (
        a === 0 ||
        a === 10 ||
        a === 127 ||
        (a === 169 && b === 254) ||
        (a === 172 && b >= 16 && b <= 31) ||
        (a === 192 && b === 168) ||
        (a === 100 && b >= 64 && b <= 127)
      ) {
        return false;
      }
    }

    // Block IPv6 loopback (::1), unspecified (::), IPv4-mapped (::ffff:), link-local (fe80:), and ULA (fc/fd)
    if (host.includes(':')) {
      const normalizedV6 = host.toLowerCase();
      if (
        normalizedV6 === '::1' ||
        normalizedV6 === '::' ||
        normalizedV6.startsWith('::ffff:') ||
        normalizedV6.startsWith('fe8') ||
        normalizedV6.startsWith('fe9') ||
        normalizedV6.startsWith('fea') ||
        normalizedV6.startsWith('feb') ||
        normalizedV6.startsWith('fc') ||
        normalizedV6.startsWith('fd')
      ) {
        return false;
      }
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
  const cfg = getRuntimeIntegrationConfig();
  const providerUrl = cfg.smsProviderUrl;
  const apiKey = cfg.smsApiKey;
  const sender = cfg.smsSender || 'OxideTech';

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
      redirect: 'error',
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

  const cfg = getRuntimeIntegrationConfig();

  if (params.channel === 'SMS') {
    const providerUrl = cfg.smsProviderUrl;
    const apiKey = cfg.smsApiKey;
    const sender = cfg.smsSender || 'OxideTech';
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
        redirect: 'error',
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
    const botToken = cfg.telegramBotToken;
    const chatId = cfg.telegramChatId || params.recipient;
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
        redirect: 'error',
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
      ? cfg.baleWebhookUrl
      : cfg.whatsappWebhookUrl;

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
      redirect: 'error',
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
