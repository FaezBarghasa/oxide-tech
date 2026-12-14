import React, { useState } from 'react';
import { Copy, Check } from 'lucide-react';
import OxideLogo from './OxideLogo';
import { t } from '../lib/i18n';
import { telemetry } from '../lib/analytics';
import { motion, AnimatePresence } from 'motion/react';
import { SPRING_SNAPPY } from './MotionPrimitives';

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
    setTimeout(() => setCopiedItem(null), 2000);
  };

  return (
    <footer className="relative z-10">
      <div className="h-16 bg-gradient-to-b from-[#0b0908]/0 to-[#07070a] pointer-events-none" />

      <div className="bg-[#07070a] border-t border-[#c1552c]/20">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-16 text-start">
          <div className="grid grid-cols-1 md:grid-cols-12 gap-10">
            {/* Col 1: Brand & Mission */}
            <div className="col-span-12 md:col-span-4">
              <div className="flex items-center gap-3 mb-4">
                <OxideLogo className="w-8 h-8" />
                <div className="font-display text-xl text-[#fbfbfb] font-bold">
                  {t('FOOT_TITLE', lang)}
                </div>
              </div>
              <p
                className={`text-xs sm:text-[13px] text-[#c8bcb4] max-w-sm mb-5 font-normal ${
                  isRtl ? 'leading-[1.9]' : 'leading-relaxed'
                }`}
              >
                {t('FOOT_DESC', lang)}
              </p>
              <div className="text-xs text-[#ff7f41] font-medium">
                {t('FOOT_ORIGIN', lang)}
              </div>
            </div>

            {/* Col 2: Quick Links */}
            <div className="col-span-6 md:col-span-3">
              <div className="text-[#ff7f41] mb-4 text-xs font-bold">
                {t('FOOT_RESOURCES', lang)}
              </div>
              <ul className="flex flex-col gap-2.5 text-xs sm:text-[13px] text-[#c8bcb4]">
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
                      className="nav-link hover:text-[#ff7f41] transition-colors duration-200"
                    >
                      {t(link.key, lang)}
                    </a>
                  </li>
                ))}
              </ul>
            </div>

            {/* Col 3: Direct Contacts */}
            <div className="col-span-6 md:col-span-5">
              <div className="text-[#ff7f41] mb-4 text-xs font-bold">
                {isRtl ? 'راه‌های ارتباط مستقیم تلفنی و جیمیل' : 'Direct Phone & Gmail Contacts'}
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                {/* Monib */}
                <motion.div
                  className="p-3.5 surface-card rounded-sm space-y-1.5"
                  whileHover={{ y: -2, transition: SPRING_SNAPPY }}
                >
                  <div className="font-bold text-[#fbfbfb]">
                    {isRtl ? 'منیب مختاری (مدیرعامل)' : 'Monib Mokhtari (CEO)'}
                  </div>
                  <div className="flex items-center justify-between text-[11px] font-mono tabular-nums" dir="ltr">
                    <a
                      href="tel:+989123069848"
                      className="text-[#ff7f41] hover:underline dir-ltr text-xs font-bold"
                      dir="ltr"
                    >
                      +98 912 3069 848
                    </a>
                  </div>
                  <div className="flex items-center justify-between text-[10px] font-mono text-[#c8bcb4]">
                    <a
                      href="mailto:monib.mokhtari85@gmail.com"
                      className="hover:text-white truncate font-mono dir-ltr"
                      dir="ltr"
                    >
                      monib.mokhtari85@gmail.com
                    </a>
                    <motion.button
                      type="button"
                      onClick={() => handleCopy('monib.mokhtari85@gmail.com', 'monib_f')}
                      whileTap={{ scale: 0.88 }}
                      className="text-[#8f7e74] hover:text-[#ff7f41] cursor-pointer ms-1 transition-colors"
                      aria-label="Copy Monib email"
                    >
                      <AnimatePresence mode="wait" initial={false}>
                        {copiedItem === 'monib_f' ? (
                          <motion.span key="ok" initial={{ scale: 0.6 }} animate={{ scale: 1 }}>
                            <Check className="w-3.5 h-3.5 text-[#ff7f41]" />
                          </motion.span>
                        ) : (
                          <motion.span key="cp" initial={{ scale: 0.6 }} animate={{ scale: 1 }}>
                            <Copy className="w-3.5 h-3.5" />
                          </motion.span>
                        )}
                      </AnimatePresence>
                    </motion.button>
                  </div>
                </motion.div>

                {/* Faez */}
                <motion.div
                  className="p-3.5 surface-card rounded-sm space-y-1.5"
                  whileHover={{ y: -2, transition: SPRING_SNAPPY }}
                >
                  <div className="font-bold text-[#fbfbfb]">
                    {isRtl ? 'فائز برق‌آسا (مدیر فنی)' : 'Faez Barghasa (CTO)'}
                  </div>
                  <div className="flex items-center justify-between text-[11px] font-mono tabular-nums" dir="ltr">
                    <a
                      href="tel:+989355085393"
                      className="text-[#ff7f41] hover:underline dir-ltr text-xs font-bold"
                      dir="ltr"
                    >
                      +98 935 5085 393
                    </a>
                  </div>
                  <div className="flex items-center justify-between text-[10px] font-mono text-[#c8bcb4]">
                    <a
                      href="mailto:faez.barghasa.org@gmail.com"
                      className="hover:text-white truncate font-mono dir-ltr"
                      dir="ltr"
                    >
                      faez.barghasa.org@gmail.com
                    </a>
                    <motion.button
                      type="button"
                      onClick={() => handleCopy('faez.barghasa.org@gmail.com', 'faez_f')}
                      whileTap={{ scale: 0.88 }}
                      className="text-[#8f7e74] hover:text-[#ff7f41] cursor-pointer ms-1 transition-colors"
                      aria-label="Copy Faez email"
                    >
                      <AnimatePresence mode="wait" initial={false}>
                        {copiedItem === 'faez_f' ? (
                          <motion.span key="ok" initial={{ scale: 0.6 }} animate={{ scale: 1 }}>
                            <Check className="w-3.5 h-3.5 text-[#ff7f41]" />
                          </motion.span>
                        ) : (
                          <motion.span key="cp" initial={{ scale: 0.6 }} animate={{ scale: 1 }}>
                            <Copy className="w-3.5 h-3.5" />
                          </motion.span>
                        )}
                      </AnimatePresence>
                    </motion.button>
                  </div>
                </motion.div>
              </div>

              {/* Corporate Email */}
              <div className="mt-3 flex items-center justify-between p-3 surface-card rounded-sm text-xs">
                <span className="text-[#8f7e74] font-medium">
                  {isRtl ? 'جیمیل سازمانی:' : 'Corporate Gmail:'}
                </span>
                <div className="flex items-center gap-2 font-mono" dir="ltr">
                  <a
                    href="mailto:oxide.embedded@gmail.com"
                    className="text-[#ff7f41] hover:underline font-mono dir-ltr"
                    dir="ltr"
                  >
                    oxide.embedded@gmail.com
                  </a>
                  <motion.button
                    type="button"
                    onClick={() => handleCopy('oxide.embedded@gmail.com', 'office_f')}
                    whileTap={{ scale: 0.88 }}
                    className="text-[#8f7e74] hover:text-white cursor-pointer transition-colors"
                    aria-label="Copy corporate email"
                  >
                    {copiedItem === 'office_f' ? (
                      <Check className="w-3.5 h-3.5 text-[#ff7f41]" />
                    ) : (
                      <Copy className="w-3.5 h-3.5" />
                    )}
                  </motion.button>
                </div>
              </div>
            </div>
          </div>

          {/* Quiet Bottom Bar */}
          <div className="mt-12 pt-8 border-t border-white/6 flex flex-col md:flex-row justify-between items-center gap-4 text-xs text-[#8f7e74]">
            <div>{t('FOOT_COPYRIGHT', lang)}</div>
            <div className="font-mono text-[11px] text-[#c8bcb4] dir-ltr" dir="ltr">
              Rust no_std · RTIC v2 · Slint HMI
            </div>
          </div>
        </div>
      </div>
    </footer>
  );
};

export default Footer;
