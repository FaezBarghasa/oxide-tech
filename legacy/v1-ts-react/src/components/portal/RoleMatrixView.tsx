import React from 'react';
import { motion } from 'motion/react';
import { Check, Minus, ArrowRightLeft, Lock } from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { ROLES, ROLE_ORDER, ALL_PERMISSIONS, hasPermission } from '../../lib/rbac';
import { UserRole } from '../../types/auth';
import { SpotlightCard, SPRING_SNAPPY } from '../MotionPrimitives';

interface RoleMatrixViewProps {
  lang: 'fa' | 'en';
  onRoleSwitched: (role: UserRole) => void;
}

const RoleMatrixView: React.FC<RoleMatrixViewProps> = ({ lang, onRoleSwitched }) => {
  const isRtl = lang === 'fa';
  const { currentUser, canSwitchPreviewRole, switchAdminPreviewRole } = useAuth();

  const handleSwitch = async (role: UserRole) => {
    const res = await switchAdminPreviewRole(role);
    if (res.ok) {
      onRoleSwitched(role);
    }
  };

  return (
    <div className="space-y-6 text-start">
      <div>
        <h2 className="font-display text-2xl font-bold text-[#fbfbfb]">
          {isRtl ? 'معماری نقش‌ها و ماتریس مجوزها (RBAC)' : 'Six-Role RBAC Permission Matrix'}
        </h2>
        <p className="text-xs sm:text-sm text-[#8f7e74] mt-1 max-w-3xl">
          {isRtl
            ? canSwitchPreviewRole
              ? 'تفکیک کامل سطوح دسترسی برای شش نقش اصلی سامانه اکساید تک. به عنوان مدیر ارشد می‌توانید نمای هر نقش را به‌صورت زنده بررسی کنید.'
              : 'تفکیک کامل سطوح دسترسی شش نقش اصلی که به‌صورت متمرکز در هسته سرور کنترل می‌شوند.'
            : canSwitchPreviewRole
            ? 'Server-enforced authorization matrix across all six Oxide Tech roles. As System Admin, you can preview any role workspace context.'
            : 'Server-enforced authorization matrix across all six Oxide Tech roles.'}
        </p>
      </div>

      {/* 6 Role Summary Cards */}
      <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
        {ROLE_ORDER.map((roleKey) => {
          const def = ROLES[roleKey];
          const isCurrent = currentUser?.role === roleKey;

          return (
            <SpotlightCard
              key={roleKey}
              hoverLift={-3}
              className={`p-5 rounded-sm flex flex-col justify-between ${
                isCurrent ? 'surface-elevated border-[#ff7f41]' : 'surface-card'
              }`}
            >
              <div>
                <div className="flex items-center justify-between gap-2 mb-2">
                  <span className="font-mono text-[11px] font-bold" style={{ color: def.accent }}>
                    {def.code}
                  </span>
                  <span className="font-mono text-[11px] text-[#8f7e74] tabular-nums">
                    {isRtl ? `${def.permissions.length} / ۱۵ مجوز` : `${def.permissions.length} / 15 perms`}
                  </span>
                </div>
                <h3 className="font-display text-base font-bold text-[#fbfbfb] mb-1.5">
                  {isRtl ? def.titleFa : def.titleEn}
                </h3>
                <p className="text-xs text-[#c8bcb4] leading-relaxed mb-4">
                  {isRtl ? def.summaryFa : def.summaryEn}
                </p>
              </div>

              <div className="pt-3 border-t border-white/8 flex items-center justify-between">
                <span className="font-mono text-[11px] text-[#8f7e74]">{def.id}</span>
                {isCurrent ? (
                  <span className="text-xs font-semibold text-[#ff7f41]">
                    {isRtl ? 'نقش فعال فعلی' : 'Active Role'}
                  </span>
                ) : canSwitchPreviewRole ? (
                  <motion.button
                    type="button"
                    onClick={() => handleSwitch(roleKey)}
                    whileTap={{ scale: 0.95 }}
                    transition={SPRING_SNAPPY}
                    className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#c8bcb4] hover:text-[#ff7f41] cursor-pointer transition-colors"
                  >
                    <ArrowRightLeft className="w-3.5 h-3.5" />
                    <span>{isRtl ? 'پیش‌نمایش این نقش' : 'Preview Role'}</span>
                  </motion.button>
                ) : (
                  <span className="inline-flex items-center gap-1 text-[11px] text-[#8f7e74]">
                    <Lock className="w-3 h-3" />
                    <span>{isRtl ? 'نیازمند دسترسی ادمین' : 'Admin Only'}</span>
                  </span>
                )}
              </div>
            </SpotlightCard>
          );
        })}
      </div>

      {/* Granular Permission Table */}
      <div className="surface-card rounded-sm overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-xs">
            <thead>
              <tr className="border-b border-white/10 bg-[#14110f]">
                <th className="py-3.5 px-4 text-start text-[#8f7e74] font-semibold">
                  {isRtl ? 'مجوز عملیاتی' : 'Permission Capability'}
                </th>
                <th className="py-3.5 px-3 text-start text-[#8f7e74] font-semibold">
                  {isRtl ? 'گروه' : 'Domain'}
                </th>
                {ROLE_ORDER.map((r) => {
                  const isCurrent = currentUser?.role === r;
                  return (
                    <th
                      key={r}
                      className={`py-3.5 px-3 text-center font-semibold whitespace-nowrap ${
                        isCurrent ? 'bg-[#c1552c]/15 text-[#ff7f41]' : 'text-[#c8bcb4]'
                      }`}
                    >
                      <div>{isRtl ? ROLES[r].shortFa : ROLES[r].shortEn}</div>
                      <div className="font-mono text-[9px] text-[#8f7e74] mt-0.5">{r}</div>
                    </th>
                  );
                })}
              </tr>
            </thead>
            <tbody className="divide-y divide-white/6">
              {ALL_PERMISSIONS.map((perm) => (
                <tr key={perm.id} className="hover:bg-white/[0.02] transition-colors">
                  <td className="py-3 px-4">
                    <div className="font-medium text-[#fbfbfb]">
                      {isRtl ? perm.labelFa : perm.labelEn}
                    </div>
                    <div className="font-mono text-[10px] text-[#8f7e74] dir-ltr" dir="ltr">
                      {perm.id}
                    </div>
                  </td>
                  <td className="py-3 px-3 text-[11px] text-[#8f7e74] whitespace-nowrap">
                    {isRtl ? perm.groupFa : perm.groupEn}
                  </td>
                  {ROLE_ORDER.map((r) => {
                    const allowed = hasPermission(r, perm.id);
                    const isCurrent = currentUser?.role === r;
                    return (
                      <td
                        key={r}
                        className={`py-3 px-3 text-center ${isCurrent ? 'bg-[#c1552c]/8' : ''}`}
                      >
                        {allowed ? (
                          <Check
                            className="w-4 h-4 mx-auto"
                            style={{ color: ROLES[r].accent }}
                            aria-label="Allowed"
                          />
                        ) : (
                          <Minus
                            className="w-3.5 h-3.5 mx-auto text-[#8f7e74]/35"
                            aria-label="Denied"
                          />
                        )}
                      </td>
                    );
                  })}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};

export default RoleMatrixView;
