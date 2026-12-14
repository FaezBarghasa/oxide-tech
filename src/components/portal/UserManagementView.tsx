import React, { useState } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { Search, UserPlus, Trash2, Ban, CheckCircle2, X, Shield, KeyRound, AlertCircle } from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { ROLES, ROLE_ORDER, hasPermission } from '../../lib/rbac';
import { UserRole } from '../../types/auth';
import { EASE_EXPO, SPRING_SNAPPY } from '../MotionPrimitives';

interface UserManagementViewProps {
  lang: 'fa' | 'en';
}

const UserManagementView: React.FC<UserManagementViewProps> = ({ lang }) => {
  const isRtl = lang === 'fa';
  const {
    currentUser,
    users,
    createManagedUser,
    updateUserRole,
    updateUserStatus,
    setUserPassword,
    deleteUser,
  } = useAuth();

  const canManage = currentUser ? hasPermission(currentUser.role, 'users:manage') : false;
  const canAssignRoles = currentUser ? hasPermission(currentUser.role, 'roles:assign') : false;

  const [search, setSearch] = useState('');
  const [roleFilter, setRoleFilter] = useState<'all' | UserRole>('all');
  const [showAddForm, setShowAddForm] = useState(false);

  // Add user form state
  const [newNameFa, setNewNameFa] = useState('');
  const [newNameEn, setNewNameEn] = useState('');
  const [newEmail, setNewEmail] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [newRole, setNewRole] = useState<UserRole>('worker');
  const [newDept, setNewDept] = useState('');

  // Inline password reset target
  const [pwdTargetId, setPwdTargetId] = useState<string | null>(null);
  const [pwdValue, setPwdValue] = useState('');

  const [formError, setFormError] = useState<string | null>(null);
  const [formSuccess, setFormSuccess] = useState<string | null>(null);

  const showToast = (msg: string) => {
    setFormSuccess(msg);
    setTimeout(() => setFormSuccess(null), 3500);
  };

  const filteredUsers = users.filter((u) => {
    if (roleFilter !== 'all' && u.role !== roleFilter) return false;
    const q = search.trim().toLowerCase();
    if (!q) return true;
    return (
      u.fullNameFa.toLowerCase().includes(q) ||
      u.fullNameEn.toLowerCase().includes(q) ||
      u.email.toLowerCase().includes(q) ||
      u.employeeCode.toLowerCase().includes(q)
    );
  });

  const handleCreateUser = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);
    setFormSuccess(null);

    const res = await createManagedUser({
      fullNameFa: newNameFa || newNameEn,
      fullNameEn: newNameEn || newNameFa,
      email: newEmail,
      password: newPassword,
      role: newRole,
      departmentFa: newDept || undefined,
      departmentEn: newDept || undefined,
    });

    if (!res.ok) {
      setFormError(isRtl ? res.errorFa || 'خطا در ایجاد کاربر' : res.errorEn || 'Error creating user');
      return;
    }

    setNewNameFa('');
    setNewNameEn('');
    setNewEmail('');
    setNewPassword('');
    setNewDept('');
    setShowAddForm(false);
    showToast(
      isRtl
        ? `کاربر جدید با نقش ${ROLES[newRole].shortFa} در SQLite ذخیره شد.`
        : `Provisioned new ${ROLES[newRole].titleEn} account in SQLite.`
    );
  };

  const handleResetPasswordSubmit = async (e: React.FormEvent, userId: string) => {
    e.preventDefault();
    setFormError(null);
    const res = await setUserPassword(userId, pwdValue);
    if (!res.ok) {
      setFormError(isRtl ? res.errorFa || 'خطا' : res.errorEn || 'Error');
      return;
    }
    setPwdTargetId(null);
    setPwdValue('');
    showToast(
      isRtl
        ? 'رمز عبور کاربر با هش scrypt در پایگاه‌داده ذخیره شد.'
        : 'Password hashed and updated in SQLite.'
    );
  };

  return (
    <div className="space-y-6 text-start">
      {/* Header Row */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h2 className="font-display text-2xl font-bold text-[#fbfbfb]">
            {isRtl ? 'مدیریت کاربران و نقش‌ها' : 'User Directory & Role Assignment'}
          </h2>
          <p className="text-xs sm:text-sm text-[#8f7e74] mt-1">
            {isRtl
              ? canManage
                ? 'ایجاد حساب جدید، تغییر لحظه‌ای نقش‌های شش‌گانه، تنظیم رمز عبور و مدیریت وضعیت در SQLite.'
                : 'مشاهده فهرست اعضای تیم و سطوح دسترسی (تغییر نقش مخصوص مدیر ارشد است).'
              : canManage
              ? 'Provision accounts, update 6-tier RBAC roles, set passwords, and manage status in SQLite.'
              : 'Read-only personnel directory (role mutations require System Admin clearance).'}
          </p>
        </div>

        {canManage && (
          <motion.button
            type="button"
            onClick={() => setShowAddForm((prev) => !prev)}
            whileHover={{ y: -1, transition: SPRING_SNAPPY }}
            whileTap={{ scale: 0.96 }}
            className="btn-shimmer bg-[#c1552c] hover:bg-[#d9531e] text-white text-xs font-semibold px-4 py-2.5 rounded-sm flex items-center gap-2 cursor-pointer whitespace-nowrap shrink-0 self-start sm:self-auto"
          >
            {showAddForm ? <X className="w-4 h-4" /> : <UserPlus className="w-4 h-4" />}
            <span>
              {showAddForm
                ? isRtl
                  ? 'بستن فرم'
                  : 'Close Form'
                : isRtl
                ? 'افزودن کاربر جدید'
                : 'Add New User'}
            </span>
          </motion.button>
        )}
      </div>

      {/* Feedback Banners */}
      <AnimatePresence>
        {formSuccess && (
          <motion.div
            initial={{ opacity: 0, y: -8 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -8 }}
            className="p-3 rounded-sm bg-emerald-500/10 border border-emerald-500/35 text-emerald-300 text-xs flex items-center gap-2"
          >
            <CheckCircle2 className="w-4 h-4 shrink-0" />
            <span>{formSuccess}</span>
          </motion.div>
        )}
        {formError && !showAddForm && (
          <motion.div
            initial={{ opacity: 0, y: -8 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -8 }}
            className="p-3 rounded-sm bg-red-500/10 border border-red-500/35 text-red-300 text-xs flex items-center gap-2"
          >
            <AlertCircle className="w-4 h-4 shrink-0" />
            <span>{formError}</span>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Inline Add User Form */}
      <AnimatePresence>
        {showAddForm && canManage && (
          <motion.form
            initial={{ opacity: 0, y: -10 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -10 }}
            transition={{ duration: 0.25, ease: EASE_EXPO }}
            onSubmit={handleCreateUser}
            className="surface-elevated p-5 rounded-sm space-y-4"
          >
            <div className="flex items-center gap-2 text-sm font-bold text-[#fbfbfb]">
              <Shield className="w-4 h-4 text-[#ff7f41]" />
              <span>{isRtl ? 'تعریف حساب کاربری جدید در SQLite' : 'Provision New Workspace Account'}</span>
            </div>

            {formError && (
              <div className="p-2.5 rounded-sm bg-red-500/10 border border-red-500/35 text-red-300 text-xs">
                {formError}
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3.5">
              <div>
                <label className="block text-[11px] font-semibold text-[#c8bcb4] mb-1">
                  {isRtl ? 'نام فارسی' : 'Name (Farsi)'}
                </label>
                <input
                  type="text"
                  required
                  value={newNameFa}
                  onChange={(e) => setNewNameFa(e.target.value)}
                  className="w-full bg-[#0b0908] border border-white/12 focus:border-[#ff7f41] rounded-sm px-3 py-2 text-xs text-[#fbfbfb] focus:outline-none"
                  placeholder="مثلاً: رضا کریمی"
                />
              </div>

              <div>
                <label className="block text-[11px] font-semibold text-[#c8bcb4] mb-1">
                  {isRtl ? 'نام انگلیسی' : 'Name (English)'}
                </label>
                <input
                  type="text"
                  value={newNameEn}
                  onChange={(e) => setNewNameEn(e.target.value)}
                  dir="ltr"
                  className="w-full bg-[#0b0908] border border-white/12 focus:border-[#ff7f41] rounded-sm px-3 py-2 text-xs text-[#fbfbfb] focus:outline-none dir-ltr"
                  placeholder="e.g. Reza Karimi"
                />
              </div>

              <div>
                <label className="block text-[11px] font-semibold text-[#c8bcb4] mb-1">
                  {isRtl ? 'نقش دسترسی' : 'Assigned Role'}
                </label>
                <select
                  value={newRole}
                  onChange={(e) => setNewRole(e.target.value as UserRole)}
                  className="w-full bg-[#0b0908] border border-white/12 focus:border-[#ff7f41] rounded-sm px-3 py-2 text-xs font-semibold text-[#fbfbfb] focus:outline-none"
                >
                  {ROLE_ORDER.map((r) => (
                    <option key={r} value={r} className="bg-[#14110f]">
                      {isRtl ? ROLES[r].titleFa : ROLES[r].titleEn}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-[11px] font-semibold text-[#c8bcb4] mb-1">
                  {isRtl ? 'ایمیل' : 'Email'}
                </label>
                <input
                  type="email"
                  required
                  value={newEmail}
                  onChange={(e) => setNewEmail(e.target.value)}
                  dir="ltr"
                  className="w-full bg-[#0b0908] border border-white/12 focus:border-[#ff7f41] rounded-sm px-3 py-2 text-xs font-mono text-[#fbfbfb] focus:outline-none dir-ltr"
                  placeholder="member@oxide-tech.com"
                />
              </div>

              <div>
                <label className="block text-[11px] font-semibold text-[#c8bcb4] mb-1">
                  {isRtl ? 'رمز عبور اولیه' : 'Initial Password'}
                </label>
                <input
                  type="password"
                  required
                  minLength={6}
                  value={newPassword}
                  onChange={(e) => setNewPassword(e.target.value)}
                  dir="ltr"
                  className="w-full bg-[#0b0908] border border-white/12 focus:border-[#ff7f41] rounded-sm px-3 py-2 text-xs font-mono text-[#fbfbfb] focus:outline-none dir-ltr"
                  placeholder="min 6 chars"
                />
              </div>

              <div>
                <label className="block text-[11px] font-semibold text-[#c8bcb4] mb-1">
                  {isRtl ? 'واحد / بخش' : 'Department'}
                </label>
                <input
                  type="text"
                  value={newDept}
                  onChange={(e) => setNewDept(e.target.value)}
                  className="w-full bg-[#0b0908] border border-white/12 focus:border-[#ff7f41] rounded-sm px-3 py-2 text-xs text-[#fbfbfb] focus:outline-none"
                  placeholder={isRtl ? 'مثلاً: آزمایشگاه کالیبراسیون' : 'e.g. Calibration Lab'}
                />
              </div>
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setShowAddForm(false)}
                className="px-4 py-2 text-xs text-[#c8bcb4] hover:text-white border border-white/12 rounded-sm cursor-pointer"
              >
                {isRtl ? 'انصراف' : 'Cancel'}
              </button>
              <button
                type="submit"
                className="px-5 py-2 text-xs font-semibold bg-[#c1552c] hover:bg-[#d9531e] text-white rounded-sm cursor-pointer"
              >
                {isRtl ? 'ثبت و ایجاد حساب' : 'Create Account'}
              </button>
            </div>
          </motion.form>
        )}
      </AnimatePresence>

      {/* Filters & Search Bar */}
      <div className="flex flex-col lg:flex-row items-stretch lg:items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-1 p-1 bg-[#14110f] border border-white/8 rounded-sm">
          <button
            type="button"
            onClick={() => setRoleFilter('all')}
            className={`relative px-3 py-1.5 text-xs font-semibold rounded-xs cursor-pointer transition-colors whitespace-nowrap ${
              roleFilter === 'all' ? 'text-white' : 'text-[#8f7e74] hover:text-[#c8bcb4]'
            }`}
          >
            {roleFilter === 'all' && (
              <motion.span
                layoutId="userRoleFilterPill"
                transition={SPRING_SNAPPY}
                className="absolute inset-0 bg-[#c1552c] rounded-xs"
              />
            )}
            <span className="relative z-10">
              {isRtl ? `همه (${users.length})` : `All (${users.length})`}
            </span>
          </button>

          {ROLE_ORDER.map((r) => {
            const count = users.filter((u) => u.role === r).length;
            const active = roleFilter === r;
            return (
              <button
                key={r}
                type="button"
                onClick={() => setRoleFilter(r)}
                className={`relative px-3 py-1.5 text-xs font-semibold rounded-xs cursor-pointer transition-colors whitespace-nowrap ${
                  active ? 'text-white' : 'text-[#8f7e74] hover:text-[#c8bcb4]'
                }`}
              >
                {active && (
                  <motion.span
                    layoutId="userRoleFilterPill"
                    transition={SPRING_SNAPPY}
                    className="absolute inset-0 bg-[#c1552c] rounded-xs"
                  />
                )}
                <span className="relative z-10">
                  {isRtl ? ROLES[r].shortFa : ROLES[r].shortEn} ({count})
                </span>
              </button>
            );
          })}
        </div>

        <div className="relative w-full lg:w-72">
          <Search className="w-4 h-4 text-[#8f7e74] absolute start-3 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder={isRtl ? 'جستجوی نام، ایمیل یا کد پرسنلی...' : 'Search name, email, or code...'}
            className="w-full bg-[#14110f] border border-white/10 focus:border-[#ff7f41] rounded-sm ps-9 pe-3 py-2 text-xs text-[#fbfbfb] placeholder-[#8f7e74] focus:outline-none"
          />
        </div>
      </div>

      {/* High-Density Personnel Data Grid */}
      <div className="surface-card rounded-sm overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-xs">
            <thead>
              <tr className="border-b border-white/10 bg-[#14110f] text-[#8f7e74] font-semibold">
                <th className="py-3 px-4 text-start">{isRtl ? 'کد' : 'Code'}</th>
                <th className="py-3 px-4 text-start">{isRtl ? 'نام و واحد' : 'Member & Department'}</th>
                <th className="py-3 px-4 text-start">{isRtl ? 'ایمیل' : 'Email'}</th>
                <th className="py-3 px-4 text-start">{isRtl ? 'نقش دسترسی' : 'Role'}</th>
                <th className="py-3 px-4 text-start">{isRtl ? 'وضعیت' : 'Status'}</th>
                {canManage && <th className="py-3 px-4 text-end">{isRtl ? 'عملیات' : 'Actions'}</th>}
              </tr>
            </thead>
            <tbody className="divide-y divide-white/6">
              {filteredUsers.map((u) => {
                const roleDef = ROLES[u.role];
                const isSelf = currentUser?.id === u.id;
                const isEditingPwd = pwdTargetId === u.id;

                return (
                  <React.Fragment key={u.id}>
                    <tr className="hover:bg-white/[0.025] transition-colors">
                      <td className="py-3 px-4 font-mono text-[11px] text-[#8f7e74] whitespace-nowrap tabular-nums dir-ltr" dir="ltr">
                        {u.employeeCode}
                      </td>
                      <td className="py-3 px-4">
                        <div className="font-semibold text-[#fbfbfb] flex items-center gap-2">
                          <span>{isRtl ? u.fullNameFa : u.fullNameEn}</span>
                          {isSelf && (
                            <span className="text-[10px] font-mono text-[#ff7f41]">
                              ({isRtl ? 'شما' : 'You'})
                            </span>
                          )}
                        </div>
                        <div className="text-[11px] text-[#8f7e74] mt-0.5">
                          {isRtl ? u.departmentFa : u.departmentEn}
                        </div>
                      </td>
                      <td className="py-3 px-4 font-mono text-[11px] text-[#c8bcb4] dir-ltr" dir="ltr">
                        <div>{u.email}</div>
                        <div className="flex items-center gap-2 mt-0.5">
                          {u.role !== 'visitor' && !u.hasPassword && (
                            <span className="text-[10px] text-amber-400">
                              {isRtl ? 'بدون رمز عبور' : 'No password set'}
                            </span>
                          )}
                          {(u.passkeyCount ?? 0) > 0 && (
                            <span className="text-[10px] text-emerald-400">
                              {isRtl ? `${u.passkeyCount} کلید بیومتریک` : `${u.passkeyCount} passkey(s)`}
                            </span>
                          )}
                        </div>
                      </td>
                      <td className="py-3 px-4 whitespace-nowrap">
                        {canAssignRoles && !isSelf ? (
                          <select
                            value={u.role}
                            onChange={async (e) => {
                              const res = await updateUserRole(u.id, e.target.value as UserRole);
                              if (!res.ok) {
                                setFormError(isRtl ? res.errorFa || 'خطا' : res.errorEn || 'Error');
                              }
                            }}
                            className="bg-[#0b0908] border border-white/15 focus:border-[#ff7f41] rounded-xs px-2.5 py-1.5 text-xs font-semibold focus:outline-none cursor-pointer"
                            style={{ color: roleDef.accent }}
                            aria-label={`Change role for ${u.fullNameEn}`}
                          >
                            {ROLE_ORDER.map((r) => (
                              <option key={r} value={r} className="bg-[#14110f] text-[#fbfbfb]">
                                {isRtl ? ROLES[r].shortFa : ROLES[r].shortEn} ({ROLES[r].code})
                              </option>
                            ))}
                          </select>
                        ) : (
                          <span className="font-semibold" style={{ color: roleDef.accent }}>
                            {isRtl ? roleDef.titleFa : roleDef.titleEn}
                          </span>
                        )}
                      </td>
                      <td className="py-3 px-4 whitespace-nowrap">
                        <span
                          className={`text-xs font-semibold ${
                            u.status === 'active'
                              ? 'text-emerald-400'
                              : u.status === 'pending'
                              ? 'text-amber-400'
                              : 'text-red-400'
                          }`}
                        >
                          {u.status === 'active'
                            ? isRtl
                              ? 'فعال'
                              : 'Active'
                            : u.status === 'pending'
                            ? isRtl
                              ? 'در انتظار'
                              : 'Pending'
                            : isRtl
                            ? 'مسدود'
                            : 'Suspended'}
                        </span>
                      </td>
                      {canManage && (
                        <td className="py-3 px-4 text-end whitespace-nowrap">
                          {!isSelf ? (
                            <div className="inline-flex items-center gap-1.5">
                              <button
                                type="button"
                                onClick={() => {
                                  setPwdTargetId(isEditingPwd ? null : u.id);
                                  setPwdValue('');
                                }}
                                className="p-1.5 rounded-xs border border-white/10 hover:border-[#ff7f41]/60 text-[#c8bcb4] hover:text-[#ff7f41] cursor-pointer transition-colors"
                                title={isRtl ? 'تنظیم / تغییر رمز عبور' : 'Set or reset password'}
                              >
                                <KeyRound className="w-3.5 h-3.5" />
                              </button>
                              <button
                                type="button"
                                onClick={() =>
                                  updateUserStatus(u.id, u.status === 'active' ? 'suspended' : 'active')
                                }
                                className="p-1.5 rounded-xs border border-white/10 hover:border-[#ff7f41]/60 text-[#c8bcb4] hover:text-white cursor-pointer transition-colors"
                                title={
                                  u.status === 'active'
                                    ? isRtl
                                      ? 'مسدود کردن حساب'
                                      : 'Suspend account'
                                    : isRtl
                                    ? 'فعال‌سازی حساب'
                                    : 'Activate account'
                                }
                              >
                                {u.status === 'active' ? (
                                  <Ban className="w-3.5 h-3.5 text-amber-400" />
                                ) : (
                                  <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400" />
                                )}
                              </button>
                              <button
                                type="button"
                                onClick={() => deleteUser(u.id)}
                                className="p-1.5 rounded-xs border border-white/10 hover:border-red-500/60 text-[#8f7e74] hover:text-red-400 cursor-pointer transition-colors"
                                title={isRtl ? 'حذف حساب' : 'Delete account'}
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            </div>
                          ) : (
                            <span className="text-[11px] text-[#8f7e74]">—</span>
                          )}
                        </td>
                      )}
                    </tr>

                    {isEditingPwd && canManage && (
                      <tr className="bg-[#14110f]">
                        <td colSpan={6} className="px-4 py-3">
                          <form
                            onSubmit={(e) => handleResetPasswordSubmit(e, u.id)}
                            className="flex flex-wrap items-center gap-2.5"
                          >
                            <span className="text-[11px] text-[#c8bcb4]">
                              {isRtl
                                ? `تنظیم رمز عبور برای ${u.fullNameFa}:`
                                : `Set password for ${u.fullNameEn}:`}
                            </span>
                            <input
                              type="password"
                              required
                              minLength={6}
                              value={pwdValue}
                              onChange={(e) => setPwdValue(e.target.value)}
                              dir="ltr"
                              placeholder="min 6 chars"
                              className="bg-[#0b0908] border border-white/15 focus:border-[#ff7f41] rounded-xs px-3 py-1.5 text-xs font-mono text-[#fbfbfb] focus:outline-none dir-ltr"
                            />
                            <button
                              type="submit"
                              className="px-3.5 py-1.5 text-xs font-semibold bg-[#c1552c] hover:bg-[#d9531e] text-white rounded-xs cursor-pointer"
                            >
                              {isRtl ? 'ذخیره رمز' : 'Save Password'}
                            </button>
                            <button
                              type="button"
                              onClick={() => setPwdTargetId(null)}
                              className="px-3 py-1.5 text-xs text-[#8f7e74] hover:text-white cursor-pointer"
                            >
                              {isRtl ? 'انصراف' : 'Cancel'}
                            </button>
                          </form>
                        </td>
                      </tr>
                    )}
                  </React.Fragment>
                );
              })}

              {filteredUsers.length === 0 && (
                <tr>
                  <td colSpan={canManage ? 6 : 5} className="py-10 text-center text-[#8f7e74]">
                    {isRtl ? 'کاربری با این مشخصات یافت نشد.' : 'No users match the current filter.'}
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};

export default UserManagementView;
