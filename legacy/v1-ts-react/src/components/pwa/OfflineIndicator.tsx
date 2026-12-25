import React from 'react';
import { WifiOff, RefreshCw } from 'lucide-react';
import { useOnlineStatus } from '../../hooks/useOnlineStatus';

interface OfflineIndicatorProps {
  lang: 'fa' | 'en';
  pendingTimerCount?: number;
  onRetrySync?: () => void;
}

export const OfflineIndicator: React.FC<OfflineIndicatorProps> = ({
  lang,
  pendingTimerCount = 0,
  onRetrySync,
}) => {
  const isRtl = lang === 'fa';
  const isOnline = useOnlineStatus();

  if (isOnline && pendingTimerCount === 0) return null;

  return (
    <div className="fixed bottom-4 start-4 z-50 flex items-center gap-2.5 rounded-sm bg-[#161210]/95 border border-amber-500/50 px-3.5 py-2 text-xs font-semibold text-amber-300 shadow-2xl backdrop-blur-md">
      {!isOnline ? (
        <>
          <WifiOff className="w-4 h-4 text-amber-400 shrink-0" />
          <span>
            {isRtl
              ? `حالت آفلاین فعال · ${pendingTimerCount} رویداد تایمر در صف همگام‌سازی`
              : `Offline Mode · ${pendingTimerCount} timer events queued`}
          </span>
        </>
      ) : (
        <>
          <RefreshCw className="w-4 h-4 text-[#ff7f41] shrink-0" />
          <span>
            {isRtl
              ? `${pendingTimerCount} تایمر کارگاه در انتظار ارسال به سرور`
              : `${pendingTimerCount} queued workshop timers ready to sync`}
          </span>
          {onRetrySync && (
            <button
              type="button"
              onClick={onRetrySync}
              className="px-2 py-0.5 bg-[#c1552c] text-white rounded-xs text-[11px] cursor-pointer"
            >
              {isRtl ? 'همگام‌سازی' : 'Sync'}
            </button>
          )}
        </>
      )}
    </div>
  );
};
