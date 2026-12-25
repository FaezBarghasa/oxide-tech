import React, { useState } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { Phone, Mail, X, PhoneCall, Copy, Check } from 'lucide-react';
import { telemetry } from '../lib/analytics';
import { EASE_EXPO, SPRING_SNAPPY } from './MotionPrimitives';

interface FloatingContactProps {
  lang: 'fa' | 'en';
}

const containerVariants = {
  hidden: {},
  visible: { transition: { staggerChildren: 0.045, delayChildren: 0.03 } },
};

const itemVariants = {
  hidden: { opacity: 0, y: 10, scale: 0.97 },
  visible: { opacity: 1, y: 0, scale: 1, transition: { ease: EASE_EXPO, duration: 0.28 } },
};

const FloatingContact: React.FC<FloatingContactProps> = ({ lang }) => {
  const isRtl = lang === 'fa';
  const [open, setOpen] = useState(false);
  const [copiedItem, setCopiedItem] = useState<string | null>(null);

  const handleCopy = (text: string, id: string) => {
    navigator.clipboard.writeText(text);
    setCopiedItem(id);
    telemetry.track(`copy_${id}`, 'cta');
    setTimeout(() => setCopiedItem(null), 2000);
  };

  const contacts = [
    {
      id: 'monib',
      name: isRtl ? 'منیب مختاری' : 'Monib Mokhtari',
      role: isRtl ? 'مدیرعامل و معمار سیستم' : 'CEO & Architect',
      phone: '+989123069848',
      phoneDisplay: '+98 912 3069 848',
      email: 'monib.mokhtari85@gmail.com',
      accent: '#ff7f41',
    },
    {
      id: 'faez',
      name: isRtl ? 'فائز برق‌آسا' : 'Faez Barghasa',
      role: isRtl ? 'مدیر ارشد فناوری (CTO)' : 'CTO & Systems Eng',
      phone: '+989355085393',
      phoneDisplay: '+98 935 5085 393',
      email: 'faez.barghasa.org@gmail.com',
      accent: '#ff7f41',
    },
    {
      id: 'office',
      name: isRtl ? 'جیمیل سازمانی اکساید تک' : 'Oxide Tech Corporate',
      role: isRtl ? 'ارتباطات رسمی' : 'Corporate Gmail',
      phone: null,
      phoneDisplay: null,
      email: 'oxide.embedded@gmail.com',
      accent: '#d4d1da',
    },
  ];

  return (
    <div className="fixed bottom-[max(1rem,env(safe-area-inset-bottom))] start-4 sm:start-5 z-40">
      <AnimatePresence>
        {open && (
          <motion.div
            key="contact-panel"
            initial={{ opacity: 0, y: 16, scale: 0.94 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 12, scale: 0.95 }}
            transition={SPRING_SNAPPY}
            className="mb-3 w-[min(20.5rem,calc(100vw-2rem))] surface-modal p-4 rounded-sm text-start space-y-3"
          >
            {/* Header */}
            <div className="flex items-center justify-between border-b border-white/10 pb-2.5">
              <span className="text-xs font-semibold text-[#f8f8fa]">
                {isRtl ? 'ارتباط مستقیم با مهندسان' : 'Direct Engineering Lines'}
              </span>
              <motion.button
                type="button"
                onClick={() => setOpen(false)}
                whileTap={{ scale: 0.88 }}
                className="text-[#7e7b86] hover:text-white w-9 h-9 -me-1 flex items-center justify-center cursor-pointer transition-colors rounded-xs"
                aria-label="Close direct contacts"
              >
                <X className="w-4 h-4" />
              </motion.button>
            </div>

            {/* Staggered contact entries */}
            <motion.div
              className="divide-y divide-white/[0.08]"
              variants={containerVariants}
              initial="hidden"
              animate="visible"
            >
              {contacts.map((c) => (
                <motion.div
                  key={c.id}
                  variants={itemVariants}
                  className="py-2.5 first:pt-0 last:pb-0"
                >
                  <div className="flex items-center justify-between mb-1.5 gap-2">
                    <span className="text-xs font-semibold text-[#f8f8fa]">{c.name}</span>
                    <span className="text-[10px] font-medium" style={{ color: c.accent }}>
                      {c.role}
                    </span>
                  </div>

                  <div className="flex items-center gap-1.5 text-[11px] font-mono" dir="ltr">
                    {c.phone && c.phoneDisplay ? (
                      <a
                        href={`tel:${c.phone}`}
                        onClick={() => telemetry.track(`call_${c.id}`, 'cta')}
                        className="flex-1 min-h-[40px] flex items-center gap-1.5 bg-[#15151a] border border-white/[0.07] hover:bg-[#c1552c] hover:border-[#c1552c] text-[#ff7f41] hover:text-white px-2.5 py-2 rounded-xs transition-colors duration-150 dir-ltr tabular-nums"
                        dir="ltr"
                      >
                        <Phone className="w-3.5 h-3.5 shrink-0" />
                        <span className="dir-ltr text-[11px] font-semibold" dir="ltr">
                          {c.phoneDisplay}
                        </span>
                      </a>
                    ) : (
                      <a
                        href={`mailto:${c.email}`}
                        onClick={() => telemetry.track(`email_${c.id}`, 'cta')}
                        className="flex-1 min-h-[40px] flex items-center gap-1.5 bg-[#15151a] border border-white/[0.07] hover:bg-[#c1552c] hover:border-[#c1552c] text-[#d4d1da] hover:text-white px-2.5 py-2 rounded-xs transition-colors duration-150 dir-ltr truncate text-[11px]"
                        dir="ltr"
                      >
                        <Mail className="w-3.5 h-3.5 shrink-0 text-[#ff7f41]" />
                        <span className="truncate">{c.email}</span>
                      </a>
                    )}

                    {c.phone && (
                      <a
                        href={`mailto:${c.email}`}
                        onClick={() => telemetry.track(`email_${c.id}`, 'cta')}
                        className="min-w-[40px] min-h-[40px] flex items-center justify-center bg-[#15151a] border border-white/[0.07] hover:bg-[#c1552c] hover:border-[#c1552c] text-[#b8b5be] hover:text-white rounded-xs transition-colors duration-150 dir-ltr"
                        dir="ltr"
                        aria-label={`Email ${c.name}`}
                      >
                        <Mail className="w-3.5 h-3.5" />
                      </a>
                    )}

                    <motion.button
                      type="button"
                      onClick={() => handleCopy(c.email, `${c.id}_email`)}
                      whileTap={{ scale: 0.88 }}
                      className="min-w-[40px] min-h-[40px] flex items-center justify-center bg-[#15151a] border border-white/[0.07] hover:bg-[#c1552c] hover:border-[#c1552c] text-[#7e7b86] hover:text-white rounded-xs transition-colors duration-150 cursor-pointer"
                      title="Copy Gmail"
                    >
                      <AnimatePresence mode="wait" initial={false}>
                        {copiedItem === `${c.id}_email` ? (
                          <motion.span
                            key="check"
                            initial={{ scale: 0.6, opacity: 0 }}
                            animate={{ scale: 1, opacity: 1 }}
                            exit={{ scale: 0.6, opacity: 0 }}
                            transition={{ duration: 0.14 }}
                          >
                            <Check className="w-3.5 h-3.5 text-[#ff7f41]" />
                          </motion.span>
                        ) : (
                          <motion.span
                            key="copy"
                            initial={{ scale: 0.6, opacity: 0 }}
                            animate={{ scale: 1, opacity: 1 }}
                            exit={{ scale: 0.6, opacity: 0 }}
                            transition={{ duration: 0.14 }}
                          >
                            <Copy className="w-3.5 h-3.5" />
                          </motion.span>
                        )}
                      </AnimatePresence>
                    </motion.button>
                  </div>
                </motion.div>
              ))}
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Machined Anodized-Copper FAB Trigger (48x48px thumb-ergonomic) */}
      <motion.button
        type="button"
        onClick={() => {
          setOpen(!open);
          telemetry.track('floating_contact_toggle', 'cta');
        }}
        whileHover={{ scale: 1.06 }}
        whileTap={{ scale: 0.92 }}
        transition={SPRING_SNAPPY}
        className="w-12 h-12 rounded-sm bg-[#c1552c] hover:bg-[#d9531e] text-white border border-white/20 shadow-[inset_0_1px_0_rgba(255,255,255,0.22),0_12px_28px_-8px_rgba(0,0,0,0.75)] flex items-center justify-center cursor-pointer"
        aria-label="Direct Phone & Gmail Contacts"
      >
        <AnimatePresence mode="wait" initial={false}>
          {open ? (
            <motion.span
              key="close-fab"
              initial={{ rotate: -90, opacity: 0, scale: 0.7 }}
              animate={{ rotate: 0, opacity: 1, scale: 1 }}
              exit={{ rotate: 90, opacity: 0, scale: 0.7 }}
              transition={{ duration: 0.16 }}
            >
              <X className="w-5 h-5" />
            </motion.span>
          ) : (
            <motion.span
              key="open-fab"
              initial={{ rotate: 90, opacity: 0, scale: 0.7 }}
              animate={{ rotate: 0, opacity: 1, scale: 1 }}
              exit={{ rotate: -90, opacity: 0, scale: 0.7 }}
              transition={{ duration: 0.16 }}
            >
              <PhoneCall className="w-5 h-5" />
            </motion.span>
          )}
        </AnimatePresence>
      </motion.button>
    </div>
  );
};

export default FloatingContact;
