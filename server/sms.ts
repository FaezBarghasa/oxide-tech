// Configurable SMS OTP dispatcher for Oxide Tech (Kavenegar / Ghasedak / Twilio / Generic HTTPS webhook)
// Reads SMS_PROVIDER_URL, SMS_API_KEY, and SMS_SENDER strictly from server environment variables.

export interface SmsDispatchResult {
  delivered: boolean;
  sandboxMode: boolean;
  providerMessage: string;
}

function isAllowedExternalHttpsUrl(rawUrl: string): boolean {
  try {
    const parsed = new URL(rawUrl);
    if (parsed.protocol !== 'https:') return false;
    const host = parsed.hostname.toLowerCase();
    // Block localhost, metadata IPs, and private RFC1918 networks to prevent SSRF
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
