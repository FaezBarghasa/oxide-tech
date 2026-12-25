import React, { useState } from 'react';
import { Copy, Check } from 'lucide-react';
import OxideLogo from './OxideLogo';
import { PWAInstallButton } from './pwa/PWAInstallButton';
import { HairlineRule } from './MotionPrimitives';
import { t } from '../lib/i18n';
import { telemetry } from '../lib/analytics';

interface FooterProps {
  lang: 'fa' | 'en';
}

const Footer: React.FC<FooterProps> = ({ lang }) => {
  const isRtl = lang === 'fa';
  const [copiedItem, setCopiedItem] = useState<string | null>(null);

  const handleCopy = (text: string, id: string) => {
    navigator.clipboard.writeText(text);
    setCopiedItem(id);
    telemetry.track(`footer_copy_${id}`, 'cta');
    setTimeout(() => setCopiedItem(null), 1800);
  };

  return (
    <footer className="relative z-10 bg-[#08080a]">
      <HairlineRule lang={lang} />
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-12 sm:py-16 text-start">
        <div className="grid grid-cols-1 md:grid-cols-12 gap-8 sm:gap-10">
          {/* Col 1: Brand & Mission */}
          <div className="md:col-span-4 space-y-3.5 sm:space-y-4">
            <div className="flex items-center gap-2.5">
              <OxideLogo className="w-7 h-7" />
              <div className="font-display text-lg text-[#f8f8fa] font-bold">
                {t('FOOT_TITLE', lang)}
              </div>
            </div>
            <p
              className={`text-xs sm:text-[13px] text-[#9e9aa6] max-w-sm font-normal ${
                isRtl ? 'leading-[1.92]' : 'leading-relaxed'
              }`}
            >
              {t('FOOT_DESC', lang)}
            </p>
            <div className="text-xs text-[#ff7f41] font-medium">
              {t('FOOT_ORIGIN', lang)}
            </div>
          </div>

          {/* Col 2: Navigation Mirror */}
          <div className="md:col-span-3">
            <div className="text-[#f8f8fa] mb-3 sm:mb-4 text-xs font-semibold">
              {t('FOOT_RESOURCES', lang)}
            </div>
            <ul className="grid grid-cols-2 md:grid-cols-1 gap-x-4 gap-y-1 sm:gap-y-2 text-xs sm:text-[13px] text-[#9e9aa6]">
              {[
                { href: '#manifesto', key: 'NAV_MANIFESTO' },
                { href: '#tech', key: 'NAV_TECH' },
                { href: '#products', key: 'NAV_PRODUCTS' },
                { href: '#architects', key: 'NAV_ARCHITECTS' },
                { href: '#opensource', key: 'NAV_OPENSOURCE' },
              ].map((link) => (
                <li key={link.href}>
                  <a
                    href={link.href}
                    className="nav-link min-h-[40px] md:min-h-0 inline-flex items-center hover:text-[#f8f8fa] transition-colors duration-150"
                  >
                    {t(link.key, lang)}
                  </a>
                </li>
              ))}
            </ul>
          </div>

          {/* Col 3: Flat Hairline Direct Contacts */}
          <div className="md:col-span-5">
            <div className="text-[#f8f8fa] mb-3 sm:mb-4 text-xs font-semibold">
              {isRtl ? 'راه‌های ارتباط مستقیم تلفنی و جیمیل' : 'Direct Engineering Contacts'}
            </div>

            <div className="divide-y divide-white/[0.08] border-y border-white/[0.08] text-xs">
              <div className="py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                <div>
                  <div className="font-semibold text-[#f8f8fa]">
                    {isRtl ? 'منیب مختاری — مدیرعامل' : 'Monib Mokhtari · CEO'}
                  </div>
                  <a
                    href="tel:+989123069848"
                    className="text-[#ff7f41] hover:underline font-mono text-xs sm:text-[11px] tabular-nums dir-ltr inline-flex items-center min-h-[36px] sm:min-h-0 mt-0.5"
                    dir="ltr"
                  >
                    +98 912 3069 848
                  </a>
                </div>
                <div className="flex items-center justify-between sm:justify-end gap-2 font-mono text-[11px] text-[#9e9aa6] min-w-0" dir="ltr">
                  <a href="mailto:monib.mokhtari85@gmail.com" className="hover:text-[#f8f8fa] transition-colors truncate">
                    monib.mokhtari85@gmail.com
                  </a>
                  <button
                    type="button"
                    onClick={() => handleCopy('monib.mokhtari85@gmail.com', 'monib_f')}
                    className="text-[#7e7b86] hover:text-[#ff7f41] cursor-pointer min-w-[40px] min-h-[40px] sm:min-w-0 sm:min-h-0 sm:p-1 flex items-center justify-center rounded-sm hover:bg-white/[0.04] transition-colors shrink-0"
                    aria-label="Copy Monib email"
                  >
                    {copiedItem === 'monib_f' ? <Check className="w-4 h-4 sm:w-3.5 sm:h-3.5 text-[#ff7f41]" /> : <Copy className="w-4 h-4 sm:w-3.5 sm:h-3.5" />}
                  </button>
                </div>
              </div>

              <div className="py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                <div>
                  <div className="font-semibold text-[#f8f8fa]">
                    {isRtl ? 'فائز برق‌آسا — مدیر فنی' : 'Faez Barghasa · CTO'}
                  </div>
                  <a
                    href="tel:+989355085393"
                    className="text-[#ff7f41] hover:underline font-mono text-xs sm:text-[11px] tabular-nums dir-ltr inline-flex items-center min-h-[36px] sm:min-h-0 mt-0.5"
                    dir="ltr"
                  >
                    +98 935 5085 393
                  </a>
                </div>
                <div className="flex items-center justify-between sm:justify-end gap-2 font-mono text-[11px] text-[#9e9aa6] min-w-0" dir="ltr">
                  <a href="mailto:faez.barghasa.org@gmail.com" className="hover:text-[#f8f8fa] transition-colors truncate">
                    faez.barghasa.org@gmail.com
                  </a>
                  <button
                    type="button"
                    onClick={() => handleCopy('faez.barghasa.org@gmail.com', 'faez_f')}
                    className="text-[#7e7b86] hover:text-[#ff7f41] cursor-pointer min-w-[40px] min-h-[40px] sm:min-w-0 sm:min-h-0 sm:p-1 flex items-center justify-center rounded-sm hover:bg-white/[0.04] transition-colors shrink-0"
                    aria-label="Copy Faez email"
                  >
                    {copiedItem === 'faez_f' ? <Check className="w-4 h-4 sm:w-3.5 sm:h-3.5 text-[#ff7f41]" /> : <Copy className="w-4 h-4 sm:w-3.5 sm:h-3.5" />}
                  </button>
                </div>
              </div>

              <div className="py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                <span className="text-[#9e9aa6] font-medium">
                  {isRtl ? 'جیمیل سازمانی' : 'Corporate Gmail'}
                </span>
                <div className="flex items-center justify-between sm:justify-end gap-2 font-mono text-[11px] min-w-0" dir="ltr">
                  <a href="mailto:oxide.embedded@gmail.com" className="text-[#ff7f41] hover:underline truncate">
                    oxide.embedded@gmail.com
                  </a>
                  <button
                    type="button"
                    onClick={() => handleCopy('oxide.embedded@gmail.com', 'office_f')}
                    className="text-[#7e7b86] hover:text-white cursor-pointer min-w-[40px] min-h-[40px] sm:min-w-0 sm:min-h-0 sm:p-1 flex items-center justify-center rounded-sm hover:bg-white/[0.04] transition-colors shrink-0"
                    aria-label="Copy corporate email"
                  >
                    {copiedItem === 'office_f' ? <Check className="w-4 h-4 sm:w-3.5 sm:h-3.5 text-[#ff7f41]" /> : <Copy className="w-4 h-4 sm:w-3.5 sm:h-3.5" />}
                  </button>
                </div>
              </div>
            </div>
          </div>
        </div>

        {/* Quiet Bottom Bar with Optional PWA Install Action */}
        <div className="mt-10 sm:mt-12 pt-6 border-t border-white/[0.08] flex flex-col sm:flex-row justify-between items-center gap-4 text-xs text-[#7e7b86] pb-16 sm:pb-0">
          <div className="text-center sm:text-start">{t('FOOT_COPYRIGHT', lang)}</div>
          <div className="flex flex-wrap items-center justify-center gap-3 sm:gap-4">
            <PWAInstallButton lang={lang} compact />
            <span className="font-mono text-[11px] text-[#9e9aa6] dir-ltr" dir="ltr">
              Rust no_std · RTIC v2 · Slint HMI
            </span>
          </div>
        </div>
      </div>
    </footer>
  );
};

export default Footer;
