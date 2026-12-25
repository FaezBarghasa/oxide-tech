import React, { useState } from 'react';
import { Download, Smartphone, Share, X } from 'lucide-react';
import { usePWAInstall } from '../../hooks/usePWAInstall';

interface PWAInstallButtonProps {
  lang: 'fa' | 'en';
  compact?: boolean;
}

export const PWAInstallButton: React.FC<PWAInstallButtonProps> = ({ lang, compact = false }) => {
  const isRtl = lang === 'fa';
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const [showIOSGuide, setShowIOSGuide] = useState(false);

  if (isInstalled) {
    return null;
  }

  if (isInstallable) {
    return (
      <button
        type="button"
        onClick={install}
        className="h-9 px-3 bg-[#161210] hover:bg-[#1e1815] border border-[#ff7f41]/40 text-[#ff7f41] hover:text-white text-xs font-semibold rounded-sm inline-flex items-center gap-1.5 cursor-pointer transition-colors whitespace-nowrap shrink-0"
      >
        <Download className="w-3.5 h-3.5 shrink-0" />
        <span>
          {compact
            ? isRtl
              ? 'نصب'
              : 'Install'
            : isRtl
            ? 'نصب اپلیکیشن'
            : 'Install App'}
        </span>
      </button>
    );
  }

  if (isIOS) {
    return (
      <>
        <button
          type="button"
          onClick={() => setShowIOSGuide(true)}
          className="h-9 px-3 bg-[#161210] hover:bg-[#1e1815] border border-[#ff7f41]/40 text-[#ff7f41] hover:text-white text-xs font-semibold rounded-sm inline-flex items-center gap-1.5 cursor-pointer transition-colors whitespace-nowrap shrink-0"
        >
          <Smartphone className="w-3.5 h-3.5 shrink-0" />
          <span>{isRtl ? 'نصب iOS' : 'Install iOS'}</span>
        </button>

        {showIOSGuide && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4">
            <div className="w-full max-w-sm surface-elevated rounded-sm p-6 text-start space-y-4">
              <div className="flex items-center justify-between">
                <h3 className="font-display text-base font-bold text-[#fbfbfb]">
                  {isRtl ? 'نصب Oxide OS روی آیفون و آیپد' : 'Install Oxide OS on iPhone / iPad'}
                </h3>
                <button
                  type="button"
                  onClick={() => setShowIOSGuide(false)}
                  className="text-[#8f7e74] hover:text-white p-1 cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
              <ol className="space-y-2.5 text-xs text-[#c8bcb4] leading-relaxed">
                <li className="flex items-center gap-2">
                  <Share className="w-4 h-4 text-[#ff7f41] shrink-0" />
                  <span>
                    {isRtl
                      ? '۱. دکمه Share در نوار پایین مرورگر Safari را لمس کنید.'
                      : '1. Tap the Share icon in your Safari toolbar.'}
                  </span>
                </li>
                <li>
                  {isRtl
                    ? '۲. صفحه را به پایین اسکرول کرده و گزینه Add to Home Screen را انتخاب نمایید.'
                    : '2. Scroll down and tap Add to Home Screen.'}
                </li>
              </ol>
              <button
                type="button"
                onClick={() => setShowIOSGuide(false)}
                className="w-full py-2.5 bg-[#c1552c] hover:bg-[#d9531e] text-white text-xs font-semibold rounded-sm cursor-pointer"
              >
                {isRtl ? 'متوجه شدم' : 'Got it'}
              </button>
            </div>
          </div>
        )}
      </>
    );
  }

  return null;
};
