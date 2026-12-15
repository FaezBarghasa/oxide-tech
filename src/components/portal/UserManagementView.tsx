import React, { useState } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import {
  Search,
  UserPlus,
  Trash2,
  Ban,
  CheckCircle2,
  X,
  Shield,
  KeyRound,
  AlertCircle,
  Sliders,
  Smartphone,
  Lock,
} from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { ALL_PERMISSIONS, ROLES, ROLE_ORDER, hasPermission } from '../../lib/rbac';
import type { Permission, UserAccount, UserRole } from '../../types/auth';
import { EASE_EXPO, SPRING_SNAPPY } from '../MotionPrimitives';

interface UserManagementViewProps {
  lang: 'fa' | 'en';
}

const ASSIGNABLE_PERMISSIONS = ALL_PERMISSIONS.filter(
  (p) => p.id !== 'users:manage' && p.id !== 'users:view' && p.id !== 'roles:assign'
);

const UserManagementView: React.FC<UserManagementViewProps> = ({ lang }) => {
  const isRtl = lang === 'fa';
  const {
    currentUser,
    users,
    createManagedUser,
    updateUserRole,
    updateUserAccess,
    updateUserStatus,
    setUserPassword,
    deleteUser,
  } = useAuth();

  const canManage = currentUser ? hasPermission(currentUser.role, 'users:manage') : false;
  const canAssignRoles = currentUser ? hasPermission(currentUser.role, 'roles:assign') : false;

  const [search, setSearch] = useState('');
  const [roleFilter, setRoleFilter] = useState<'all' | UserRole>('all');
  const [showAddForm, setShowAddForm] = useState(false);

  // Add user form state (Username + Optional Phone + Password + Role + Compensation + Workstations)
  const [newUsername, setNewUsername] = useState('');
  const [newPhone, setNewPhone] = useState('');
  const [newNameFa, setNewNameFa] = useState('');
  const [newNameEn, setNewNameEn] = useState('');
  const [newEmail, setNewEmail] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [newRole, setNewRole] = useState<UserRole>('worker');
  const [newDept, setNewDept] = useState('');
  const [newPayType, setNewPayType] = useState<'PIECE_RATE' | 'MONTHLY_SALARY' | 'HYBRID'>('PIECE_RATE');
  const [newMonthlySalaryIrr, setNewMonthlySalaryIrr] = useState('');
  const [newWorkstations, setNewWorkstations] = useState('');

  // Inline password reset target
  const [pwdTargetId, setPwdTargetId] = useState<string | null>(null);
  const [pwdValue, setPwdValue] = useState('');

  // Inline granular access editor target
  const [accessTargetId, setAccessTargetId] = useState<string | null>(null);
  const [accessDraft, setAccessDraft] = useState<Permission[]>([]);

  const [formError, setFormError] = useState<string | null>(null);
  const [formSuccess, setFormSuccess] = useState<string | null>(null);

  const showToast = (msg: string) => {
    setFormSuccess(msg);
    setTimeout(() => setFormSuccess(null), 3500);
  };

  if (!canManage) {
    return (
      <div className="p-8 rounded-sm bg-[#0d1018] border border-red-500/30 text-center space-y-2">
        <Lock className="w-8 h-8 text-red-400 mx-auto" />
        <h3 className="font-display text-base font-bold text-[#fbfbfb]">
          {isRtl ? 'دسترسی محدود به مدیر کل (Admin Only)' : 'Restricted to System Admin'}
        </h3>
        <p className="text-xs text-[#8f7e74]">
          {isRtl
            ? 'هیچ کاربری امکان مشاهده یا مدیریت سایر کاربران را ندارد.'
            : 'Users cannot view, create, or manage other accounts.'}
        </p>
      </div>
    );
  }

  const filteredUsers = users.filter((u) => {
    if (roleFilter !== 'all' && u.role !== roleFilter) return false;
    const q = search.trim().toLowerCase();
    if (!q) return true;
    return (
      u.username.toLowerCase().includes(q) ||
      (u.phone || '').toLowerCase().includes(q) ||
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
      username: newUsername,
      phone: newPhone || undefined,
      fullNameFa: newNameFa || newNameEn,
      fullNameEn: newNameEn || newNameFa,
      email: newEmail || undefined,
      password: newPassword,
      role: newRole,
      departmentFa: newDept || undefined,
      departmentEn: newDept || undefined,
      payType: newPayType,
      monthlySalaryIrr: newMonthlySalaryIrr ? Number(newMonthlySalaryIrr) : 0,
      assignedWorkstations: newWorkstations
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean),
    });

    if (!res.ok) {
      setFormError(isRtl ? res.errorFa || 'خطا در ایجاد کاربر' : res.errorEn || 'Error creating user');
      return;
    }

    setNewUsername('');
    setNewPhone('');
    setNewNameFa('');
    setNewNameEn('');
    setNewEmail('');
    setNewPassword('');
    setNewDept('');
    setNewPayType('PIECE_RATE');
    setNewMonthlySalaryIrr('');
    setNewWorkstations('');
    setShowAddForm(false);
    showToast(
      isRtl
        ? `کاربر @${res.user?.username} با نقش ${ROLES[newRole].shortFa} ایجاد شد.`
        : `Provisioned @${res.user?.username} (${ROLES[newRole].titleEn}) in SQLite.`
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

  const openAccessEditor = (u: UserAccount) => {
    if (accessTargetId === u.id) {
      setAccessTargetId(null);
      return;
    }
    setPwdTargetId(null);
    setAccessTargetId(u.id);
    const currentPerms = Array.isArray(u.customPermissions)
      ? u.customPermissions
      : ROLES[u.role].permissions;
    setAccessDraft(
      currentPerms.filter(
        (p) => p !== 'users:manage' && p !== 'users:view' && p !== 'roles:assign'
      )
    );
  };

  const toggleDraftPermission = (perm: Permission) => {
    setAccessDraft((prev) =>
      prev.includes(perm) ? prev.filter((p) => p !== perm) : [...prev, perm]
    );
  };

  const handleSaveCustomAccess = async (userId: string) => {
    setFormError(null);
    const res = await updateUserAccess(userId, accessDraft);
    if (!res.ok) {
      setFormError(isRtl ? res.errorFa || 'خطا' : res.errorEn || 'Error updating access');
      return;
    }
    setAccessTargetId(null);
    showToast(
      isRtl
        ? 'سطوح دسترسی اختصاصی کاربر با موفقیت ذخیره شد.'
        : 'Custom granular permissions saved for user.'
    );
  };

  const handleResetAccessToRoleDefault = async (userId: string) => {
    setFormError(null);
    const res = await updateUserAccess(userId, null);
    if (!res.ok) {
      setFormError(isRtl ? res.errorFa || 'خطا' : res.errorEn || 'Error resetting access');
      return;
    }
    setAccessTargetId(null);
    showToast(
      isRtl
        ? 'دسترسی کاربر به پیش‌فرض نقش بازنشانی شد.'
        : 'User permissions reset to role defaults.'
    );
  };

  return (
    <div className="space-y-6 text-start">
      {/* Header Row */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h2 className="font-display text-2xl font-bold text-[#fbfbfb]">
            {isRtl ? 'مدیریت کاربران، دسترسی‌ها و تایید پیامکی (Admin Only)' : 'Admin User Provisioning & Granular Access Control'}
          </h2>
          <p className="text-xs sm:text-sm text-[#8f7e74] mt-1">
            {isRtl
              ? 'فقط مدیر کل امکان ساخت کاربر (نام کاربری + شماره موبایل)، تغییر نقش و تنظیم دسترسی‌های اختصاصی را دارد.'
              : 'Only System Admin can create users (username + phone), assign roles, or customize per-user permissions.'}
          </p>
        </div>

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
              ? 'ساخت کاربر جدید'
              : 'Create New User'}
          </span>
        </motion.button>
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
        {showAddForm && (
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
              <span>{isRtl ? 'تعریف حساب کاربری جدید (ورود با نام کاربری یا شماره موبایل)' : 'Provision Private User Account (Username / Phone Login)'}</span>
            </div>

            {formError && (
              <div className="p-2.5 rounded-sm bg-red-500/10 border border-red-500/35 text-red-300 text-xs">
                {formError}
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5">
              <div>
                <label className="block text-[11px] font-semibold text-[#c8bcb4] mb-1">
                  {isRtl ? 'نام کاربری (الزامی)' : 'Username (Required)'}
                </label>
                <input
                  type="text"
                  required
                  minLength={3}
                  dir="ltr"
                  value={newUsername}
                  onChange={(e) => setNewUsername(e.target.value)}
                  className="w-full bg-[#0b0908] border border-white/12 focus:border-[#ff7f41] rounded-sm px-3 py-2 text-xs font-mono text-[#fbfbfb] focus:outline-none dir-ltr"
                  placeholder="reza.karimi"
                />
              </div>

              <div>
                <label className="block text-[11px] font-semibold text-[#c8bcb4] mb-1">
                  {isRtl ? 'شماره موبایل (اختیاری)' : 'Mobile Phone (Optional)'}
                </label>
                <input
                  type="tel"
                  dir="ltr"
                  value={newPhone}
                  onChange={(e) => setNewPhone(e.target.value)}
                  className="w-full bg-[#0b0908] border border-white/12 focus:border-[#ff7f41] rounded-sm px-3 py-2 text-xs font-mono text-[#fbfbfb] focus:outline-none dir-ltr"
                  placeholder="09123456789"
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
                  {isRtl ? 'ایمیل (اختیاری)' : 'Email (Optional)'}
                </label>
                <input
                  type="email"
                  value={newEmail}
                  onChange={(e) => setNewEmail(e.target.value)}
                  dir="ltr"
                  className="w-full bg-[#0b0908] border border-white/12 focus:border-[#ff7f41] rounded-sm px-3 py-2 text-xs font-mono text-[#fbfbfb] focus:outline-none dir-ltr"
                  placeholder="optional@oxide-tech.com"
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

              <div>
                <label className="block text-[11px] font-semibold text-[#c8bcb4] mb-1">
                  {isRtl ? 'مدل دستمزد و حقوق' : 'Compensation Model'}
                </label>
                <select
                  value={newPayType}
                  onChange={(e) => setNewPayType(e.target.value as 'PIECE_RATE' | 'MONTHLY_SALARY' | 'HYBRID')}
                  className="w-full bg-[#0b0908] border border-white/12 focus:border-[#ff7f41] rounded-sm px-3 py-2 text-xs font-semibold text-[#fbfbfb] focus:outline-none"
                >
                  <option value="PIECE_RATE" className="bg-[#14110f]">
                    {isRtl ? 'کنتراتی / کارمزدی (Piece-Rate)' : 'Piece-Rate (Workshop)'}
                  </option>
                  <option value="MONTHLY_SALARY" className="bg-[#14110f]">
                    {isRtl ? 'حقوق ثابت ماهانه (Monthly)' : 'Monthly Salary'}
                  </option>
                  <option value="HYBRID" className="bg-[#14110f]">
                    {isRtl ? 'ترکیبی ثابت + کارمزد (Hybrid)' : 'Hybrid (Base + Piece-Rate)'}
                  </option>
                </select>
              </div>

              <div>
                <label className="block text-[11px] font-semibold text-[#c8bcb4] mb-1">
                  {isRtl ? 'حقوق پایه ماهانه (ریال - اختیاری)' : 'Monthly Base Salary (IRR)'}
                </label>
                <input
                  type="number"
                  min={0}
                  dir="ltr"
                  value={newMonthlySalaryIrr}
                  onChange={(e) => setNewMonthlySalaryIrr(e.target.value)}
                  className="w-full bg-[#0b0908] border border-white/12 focus:border-[#ff7f41] rounded-sm px-3 py-2 text-xs font-mono text-[#fbfbfb] focus:outline-none dir-ltr"
                  placeholder="450000000"
                />
              </div>

              <div className="sm:col-span-2">
                <label className="block text-[11px] font-semibold text-[#c8bcb4] mb-1">
                  {isRtl ? 'ایستگاه‌های کاری مجاز (جداشده با ویرگول)' : 'Assigned Workstations (comma-separated)'}
                </label>
                <input
                  type="text"
                  dir="ltr"
                  value={newWorkstations}
                  onChange={(e) => setNewWorkstations(e.target.value)}
                  className="w-full bg-[#0b0908] border border-white/12 focus:border-[#ff7f41] rounded-sm px-3 py-2 text-xs font-mono text-[#fbfbfb] focus:outline-none dir-ltr"
                  placeholder="WS-PICK-PLACE, WS-SOLDER-POT, WS-FINAL-TEST"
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
            placeholder={
              isRtl ? 'جستجوی نام کاربری، موبایل یا نام...' : 'Search username, phone, or name...'
            }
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
                <th className="py-3 px-4 text-start">{isRtl ? 'نام کاربری / کد' : 'Username / Code'}</th>
                <th className="py-3 px-4 text-start">{isRtl ? 'نام و واحد' : 'Member & Department'}</th>
                <th className="py-3 px-4 text-start">{isRtl ? 'موبایل و تایید پیامکی' : 'Phone & SMS Status'}</th>
                <th className="py-3 px-4 text-start">{isRtl ? 'نقش و دسترسی' : 'Role & Access'}</th>
                <th className="py-3 px-4 text-start">{isRtl ? 'وضعیت' : 'Status'}</th>
                <th className="py-3 px-4 text-end">{isRtl ? 'عملیات ادمین' : 'Admin Actions'}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-white/6">
              {filteredUsers.map((u) => {
                const roleDef = ROLES[u.role];
                const isSelf = currentUser?.id === u.id;
                const isEditingPwd = pwdTargetId === u.id;
                const isEditingAccess = accessTargetId === u.id;
                const hasCustomAccess = Array.isArray(u.customPermissions);

                return (
                  <React.Fragment key={u.id}>
                    <tr className="hover:bg-white/[0.025] transition-colors">
                      <td className="py-3 px-4 font-mono text-[11px] whitespace-nowrap dir-ltr" dir="ltr">
                        <div className="font-bold text-[#ff7f41]">@{u.username}</div>
                        <div className="text-[10px] text-[#8f7e74]">{u.employeeCode}</div>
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
                        <div className="flex items-center gap-1.5">
                          <Smartphone className="w-3.5 h-3.5 text-[#8f7e74] shrink-0" />
                          <span>{u.phone || '—'}</span>
                        </div>
                        <div className="flex items-center gap-2 mt-0.5">
                          {u.phoneVerified ? (
                            <span className="text-[10px] text-emerald-400 font-semibold">
                              {isRtl ? 'تایید پیامکی ✓' : 'SMS Verified ✓'}
                            </span>
                          ) : (
                            <span className="text-[10px] text-amber-400">
                              {isRtl ? 'پیامک تایید نشده' : 'SMS Unverified'}
                            </span>
                          )}
                          {!u.hasPassword && (
                            <span className="text-[10px] text-red-400">
                              {isRtl ? 'بدون رمز' : 'No pwd'}
                            </span>
                          )}
                          {(u.passkeyCount ?? 0) > 0 && (
                            <span className="text-[10px] text-sky-400">
                              {u.passkeyCount} passkey
                            </span>
                          )}
                        </div>
                      </td>
                      <td className="py-3 px-4 whitespace-nowrap">
                        {canAssignRoles && !isSelf ? (
                          <div className="space-y-1">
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
                            {hasCustomAccess && (
                              <div className="text-[10px] font-mono text-sky-400">
                                {isRtl
                                  ? `دسترسی سفارشی (${u.customPermissions?.length} مجوز)`
                                  : `Custom ACL (${u.customPermissions?.length} perms)`}
                              </div>
                            )}
                          </div>
                        ) : (
                          <span className="font-semibold" style={{ color: roleDef.accent }}>
                            {isRtl ? roleDef.titleFa : roleDef.titleEn} (FULL)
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
                      <td className="py-3 px-4 text-end whitespace-nowrap">
                        {!isSelf ? (
                          <div className="inline-flex items-center gap-1.5">
                            <button
                              type="button"
                              onClick={() => openAccessEditor(u)}
                              className={`p-1.5 rounded-xs border cursor-pointer transition-colors ${
                                isEditingAccess
                                  ? 'border-sky-400 bg-sky-500/20 text-sky-300'
                                  : 'border-white/10 hover:border-sky-400/60 text-[#c8bcb4] hover:text-sky-300'
                              }`}
                              title={isRtl ? 'ویرایش دسترسی‌های اختصاصی' : 'Customize Granular Permissions'}
                            >
                              <Sliders className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                setAccessTargetId(null);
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
                          <span className="text-[11px] font-mono text-[#ff7f41]">SUPER_ADMIN</span>
                        )}
                      </td>
                    </tr>

                    {/* Granular Access Control Editor Row */}
                    {isEditingAccess && (
                      <tr className="bg-[#0d111a]">
                        <td colSpan={6} className="px-4 py-4 space-y-3">
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <div className="text-xs font-bold text-sky-300 flex items-center gap-2">
                              <Sliders className="w-4 h-4" />
                              <span>
                                {isRtl
                                  ? `تنظیم دقیق مجوزهای دسترسی برای @${u.username}`
                                  : `Granular Access Control Overrides for @${u.username}`}
                              </span>
                            </div>
                            <span className="text-[10px] font-mono text-[#8f7e74]">
                              {isRtl
                                ? 'مجوزهای مدیریت کاربران همواره منحصراً در اختیار ادمین باقی می‌ماند.'
                                : 'User management permissions always remain strictly Admin-only.'}
                            </span>
                          </div>

                          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2">
                            {ASSIGNABLE_PERMISSIONS.map((perm) => {
                              const checked = accessDraft.includes(perm.id);
                              return (
                                <label
                                  key={perm.id}
                                  className={`p-2 rounded-xs border text-[11px] flex items-start gap-2 cursor-pointer transition-colors ${
                                    checked
                                      ? 'bg-sky-500/12 border-sky-400/45 text-[#fbfbfb]'
                                      : 'bg-[#080a0f] border-white/8 text-[#8f7e74]'
                                  }`}
                                >
                                  <input
                                    type="checkbox"
                                    checked={checked}
                                    onChange={() => toggleDraftPermission(perm.id)}
                                    className="mt-0.5 accent-[#c1552c]"
                                  />
                                  <div>
                                    <div className="font-semibold">
                                      {isRtl ? perm.labelFa : perm.labelEn}
                                    </div>
                                    <div className="font-mono text-[10px] opacity-70">{perm.id}</div>
                                  </div>
                                </label>
                              );
                            })}
                          </div>

                          <div className="flex flex-wrap items-center justify-end gap-2 pt-1">
                            <button
                              type="button"
                              onClick={() => handleResetAccessToRoleDefault(u.id)}
                              className="px-3 py-1.5 text-xs text-amber-300 border border-amber-500/35 hover:bg-amber-500/15 rounded-xs cursor-pointer"
                            >
                              {isRtl ? 'بازنشانی به پیش‌فرض نقش' : 'Reset to Role Defaults'}
                            </button>
                            <button
                              type="button"
                              onClick={() => setAccessTargetId(null)}
                              className="px-3 py-1.5 text-xs text-[#8f7e74] hover:text-white cursor-pointer"
                            >
                              {isRtl ? 'انصراف' : 'Cancel'}
                            </button>
                            <button
                              type="button"
                              onClick={() => handleSaveCustomAccess(u.id)}
                              className="px-4 py-1.5 text-xs font-bold bg-[#c1552c] hover:bg-[#d9531e] text-white rounded-xs cursor-pointer"
                            >
                              {isRtl ? 'ذخیره دسترسی‌های کاربر' : 'Save Access Overrides'}
                            </button>
                          </div>
                        </td>
                      </tr>
                    )}

                    {/* Password Reset Row */}
                    {isEditingPwd && (
                      <tr className="bg-[#14110f]">
                        <td colSpan={6} className="px-4 py-3">
                          <form
                            onSubmit={(e) => handleResetPasswordSubmit(e, u.id)}
                            className="flex flex-wrap items-center gap-2.5"
                          >
                            <span className="text-[11px] text-[#c8bcb4]">
                              {isRtl
                                ? `تنظیم رمز عبور برای @${u.username}:`
                                : `Set password for @${u.username}:`}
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
                  <td colSpan={6} className="py-10 text-center text-[#8f7e74]">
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
