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
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-16 text-start">
        <div className="grid grid-cols-1 md:grid-cols-12 gap-10">
          {/* Col 1: Brand & Mission */}
          <div className="col-span-12 md:col-span-4 space-y-4">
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
          <div className="col-span-6 md:col-span-3">
            <div className="text-[#f8f8fa] mb-4 text-xs font-semibold">
              {t('FOOT_RESOURCES', lang)}
            </div>
            <ul className="flex flex-col gap-2.5 text-xs sm:text-[13px] text-[#9e9aa6]">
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
                    className="nav-link hover:text-[#f8f8fa] transition-colors duration-150"
                  >
                    {t(link.key, lang)}
                  </a>
                </li>
              ))}
            </ul>
          </div>

          {/* Col 3: Flat Hairline Direct Contacts */}
          <div className="col-span-6 md:col-span-5">
            <div className="text-[#f8f8fa] mb-4 text-xs font-semibold">
              {isRtl ? 'راه‌های ارتباط مستقیم تلفنی و جیمیل' : 'Direct Engineering Contacts'}
            </div>

            <div className="divide-y divide-white/[0.08] border-y border-white/[0.08] text-xs">
              <div className="py-3 flex flex-wrap items-center justify-between gap-2">
                <div>
                  <div className="font-semibold text-[#f8f8fa]">
                    {isRtl ? 'منیب مختاری — مدیرعامل' : 'Monib Mokhtari · CEO'}
                  </div>
                  <a
                    href="tel:+989123069848"
                    className="text-[#ff7f41] hover:underline font-mono text-[11px] tabular-nums dir-ltr inline-block mt-0.5"
                    dir="ltr"
                  >
                    +98 912 3069 848
                  </a>
                </div>
                <div className="flex items-center gap-2 font-mono text-[11px] text-[#9e9aa6]" dir="ltr">
                  <a href="mailto:monib.mokhtari85@gmail.com" className="hover:text-[#f8f8fa] transition-colors">
                    monib.mokhtari85@gmail.com
                  </a>
                  <button
                    type="button"
                    onClick={() => handleCopy('monib.mokhtari85@gmail.com', 'monib_f')}
                    className="text-[#7e7b86] hover:text-[#ff7f41] cursor-pointer p-1 transition-colors"
                    aria-label="Copy Monib email"
                  >
                    {copiedItem === 'monib_f' ? <Check className="w-3.5 h-3.5 text-[#ff7f41]" /> : <Copy className="w-3.5 h-3.5" />}
                  </button>
                </div>
              </div>

              <div className="py-3 flex flex-wrap items-center justify-between gap-2">
                <div>
                  <div className="font-semibold text-[#f8f8fa]">
                    {isRtl ? 'فائز برق‌آسا — مدیر فنی' : 'Faez Barghasa · CTO'}
                  </div>
                  <a
                    href="tel:+989355085393"
                    className="text-[#ff7f41] hover:underline font-mono text-[11px] tabular-nums dir-ltr inline-block mt-0.5"
                    dir="ltr"
                  >
                    +98 935 5085 393
                  </a>
                </div>
                <div className="flex items-center gap-2 font-mono text-[11px] text-[#9e9aa6]" dir="ltr">
                  <a href="mailto:faez.barghasa.org@gmail.com" className="hover:text-[#f8f8fa] transition-colors">
                    faez.barghasa.org@gmail.com
                  </a>
                  <button
                    type="button"
                    onClick={() => handleCopy('faez.barghasa.org@gmail.com', 'faez_f')}
                    className="text-[#7e7b86] hover:text-[#ff7f41] cursor-pointer p-1 transition-colors"
                    aria-label="Copy Faez email"
                  >
                    {copiedItem === 'faez_f' ? <Check className="w-3.5 h-3.5 text-[#ff7f41]" /> : <Copy className="w-3.5 h-3.5" />}
                  </button>
                </div>
              </div>

              <div className="py-3 flex flex-wrap items-center justify-between gap-2">
                <span className="text-[#9e9aa6] font-medium">
                  {isRtl ? 'جیمیل سازمانی' : 'Corporate Gmail'}
                </span>
                <div className="flex items-center gap-2 font-mono text-[11px]" dir="ltr">
                  <a href="mailto:oxide.embedded@gmail.com" className="text-[#ff7f41] hover:underline">
                    oxide.embedded@gmail.com
                  </a>
                  <button
                    type="button"
                    onClick={() => handleCopy('oxide.embedded@gmail.com', 'office_f')}
                    className="text-[#7e7b86] hover:text-white cursor-pointer p-1 transition-colors"
                    aria-label="Copy corporate email"
                  >
                    {copiedItem === 'office_f' ? <Check className="w-3.5 h-3.5 text-[#ff7f41]" /> : <Copy className="w-3.5 h-3.5" />}
                  </button>
                </div>
              </div>
            </div>
          </div>
        </div>

        {/* Quiet Bottom Bar with Optional PWA Install Action */}
        <div className="mt-12 pt-6 border-t border-white/[0.08] flex flex-col sm:flex-row justify-between items-center gap-4 text-xs text-[#7e7b86]">
          <div>{t('FOOT_COPYRIGHT', lang)}</div>
          <div className="flex items-center gap-4">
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
