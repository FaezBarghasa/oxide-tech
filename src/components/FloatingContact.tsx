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
  visible: { transition: { staggerChildren: 0.05, delayChildren: 0.04 } },
};

const itemVariants = {
  hidden: { opacity: 0, y: 10, scale: 0.96 },
  visible: { opacity: 1, y: 0, scale: 1, transition: { ease: EASE_EXPO, duration: 0.3 } },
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
      accent: '#c1552c',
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
      accent: '#eab308',
    },
  ];

  return (
    <div className="fixed bottom-6 start-6 z-40">
      <AnimatePresence>
        {open && (
          <motion.div
            key="contact-panel"
            initial={{ opacity: 0, y: 18, scale: 0.9 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 14, scale: 0.92 }}
            transition={SPRING_SNAPPY}
            className="mb-3 w-80 surface-modal p-4 rounded-sm text-start space-y-3"
          >
            {/* Header */}
            <div className="flex items-center justify-between border-b border-[#c1552c]/20 pb-2.5">
              <span className="text-xs font-bold text-[#fbfbfb]">
                {isRtl ? 'ارتباط مستقیم با مهندسان' : 'Direct Engineering Lines'}
              </span>
              <motion.button
                type="button"
                onClick={() => setOpen(false)}
                whileTap={{ scale: 0.88 }}
                className="text-[#8f7e74] hover:text-white p-1 cursor-pointer transition-colors rounded"
                aria-label="Close direct contacts"
              >
                <X className="w-4 h-4" />
              </motion.button>
            </div>

            {/* Staggered contact entries */}
            <motion.div
              className="space-y-2.5"
              variants={containerVariants}
              initial="hidden"
              animate="visible"
            >
              {contacts.map((c) => (
                <motion.div
                  key={c.id}
                  variants={itemVariants}
                  className="p-2.5 rounded-sm bg-[#0b0908] border border-[#c1552c]/20 hover:border-[#c1552c]/50 transition-colors duration-200"
                >
                  <div className="flex items-center justify-between mb-1.5 gap-2">
                    <span className="text-xs font-bold text-[#fbfbfb]">{c.name}</span>
                    <span className="text-[10px] font-medium" style={{ color: c.accent }}>
                      {c.role}
                    </span>
                  </div>

                  <div className="flex items-center gap-1.5 text-[11px] font-mono" dir="ltr">
                    {c.phone && c.phoneDisplay ? (
                      <a
                        href={`tel:${c.phone}`}
                        onClick={() => telemetry.track(`call_${c.id}`, 'cta')}
                        className="flex-1 flex items-center gap-1.5 bg-[#1b1714] hover:bg-[#c1552c] text-[#ff7f41] hover:text-white px-2 py-1.5 rounded transition-colors duration-150 dir-ltr tabular-nums"
                        dir="ltr"
                      >
                        <Phone className="w-3 h-3 shrink-0" />
                        <span className="dir-ltr text-[10px] font-bold" dir="ltr">
                          {c.phoneDisplay}
                        </span>
                      </a>
                    ) : (
                      <a
                        href={`mailto:${c.email}`}
                        onClick={() => telemetry.track(`email_${c.id}`, 'cta')}
                        className="flex-1 flex items-center gap-1.5 bg-[#1b1714] hover:bg-[#c1552c] text-[#c8bcb4] hover:text-white px-2 py-1.5 rounded transition-colors duration-150 dir-ltr truncate text-[10px]"
                        dir="ltr"
                      >
                        <Mail className="w-3 h-3 shrink-0 text-[#ff7f41]" />
                        <span className="truncate">{c.email}</span>
                      </a>
                    )}

                    {c.phone && (
                      <a
                        href={`mailto:${c.email}`}
                        onClick={() => telemetry.track(`email_${c.id}`, 'cta')}
                        className="flex items-center justify-center p-1.5 bg-[#1b1714] hover:bg-[#c1552c] text-[#c8bcb4] hover:text-white rounded transition-colors duration-150 dir-ltr"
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
                      className="p-1.5 bg-[#1b1714] hover:bg-[#c1552c] text-[#8f7e74] hover:text-white rounded transition-colors duration-150 cursor-pointer"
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

      {/* FAB Trigger with smooth icon morph */}
      <motion.button
        type="button"
        onClick={() => {
          setOpen(!open);
          telemetry.track('floating_contact_toggle', 'cta');
        }}
        whileHover={{ scale: 1.08 }}
        whileTap={{ scale: 0.9 }}
        transition={SPRING_SNAPPY}
        className="w-13 h-13 rounded-full bg-[#c1552c] hover:bg-[#d9531e] text-white shadow-[0_8px_28px_rgba(193,85,44,0.65)] flex items-center justify-center cursor-pointer"
        aria-label="Direct Phone & Gmail Contacts"
      >
        <AnimatePresence mode="wait" initial={false}>
          {open ? (
            <motion.span
              key="close-fab"
              initial={{ rotate: -90, opacity: 0, scale: 0.7 }}
              animate={{ rotate: 0, opacity: 1, scale: 1 }}
              exit={{ rotate: 90, opacity: 0, scale: 0.7 }}
              transition={{ duration: 0.18 }}
            >
              <X className="w-5 h-5" />
            </motion.span>
          ) : (
            <motion.span
              key="open-fab"
              initial={{ rotate: 90, opacity: 0, scale: 0.7 }}
              animate={{ rotate: 0, opacity: 1, scale: 1 }}
              exit={{ rotate: -90, opacity: 0, scale: 0.7 }}
              transition={{ duration: 0.18 }}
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
