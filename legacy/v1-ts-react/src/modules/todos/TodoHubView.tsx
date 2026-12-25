import React, { useState, useEffect, useCallback } from 'react';
import {
  CheckSquare,
  Plus,
  Play,
  Trash2,
  Clock,
  Sparkles,
  CheckCircle2,
  AlertCircle,
  PauseCircle,
} from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import type { TodoItem, TodoSourceType, TimeCategory } from '../../types/auth';

interface TodoHubViewProps {
  lang: 'fa' | 'en';
  onTimerStarted?: () => void;
}

const SOURCE_LABELS: Record<TodoSourceType, { fa: string; en: string; color: string }> = {
  PERSONAL: { fa: 'شخصی', en: 'PERSONAL', color: 'text-[#c8bcb4] bg-white/8' },
  WORK_ORDER: { fa: 'دستور کار', en: 'WORK ORDER', color: 'text-[#38bdf8] bg-[#38bdf8]/15' },
  PROJECT_TASK: { fa: 'پروژه R&D', en: 'R&D PROJECT', color: 'text-purple-300 bg-purple-500/15' },
  LOW_STOCK: { fa: 'کسری انبار', en: 'LOW STOCK', color: 'text-amber-300 bg-amber-500/15' },
  SLA_ALERT: { fa: 'مهلت SLA', en: 'PAYMENT SLA', color: 'text-red-300 bg-red-500/15' },
  RMA: { fa: 'تعمیرات RMA', en: 'RMA REPAIR', color: 'text-emerald-300 bg-emerald-500/15' },
};

const PRIORITY_COLORS: Record<TodoItem['priority'], string> = {
  URGENT: 'text-red-400 border-red-500/40 bg-red-500/10',
  HIGH: 'text-[#ff7f41] border-[#ff7f41]/40 bg-[#ff7f41]/10',
  MEDIUM: 'text-amber-300 border-amber-500/35 bg-amber-500/10',
  LOW: 'text-[#8f7e74] border-white/10 bg-white/5',
};

function mapSourceToTimeCategory(sourceType: TodoSourceType): TimeCategory {
  if (sourceType === 'WORK_ORDER') return 'PRODUCTION';
  if (sourceType === 'PROJECT_TASK') return 'R_AND_D';
  if (sourceType === 'RMA') return 'RMA_REPAIR';
  if (sourceType === 'SLA_ALERT' || sourceType === 'LOW_STOCK') return 'ADMIN';
  return 'TODO';
}

export const TodoHubView: React.FC<TodoHubViewProps> = ({ lang, onTimerStarted }) => {
  const isRtl = lang === 'fa';
  const { apiRequest } = useAuth();

  const [todos, setTodos] = useState<TodoItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [filterStatus, setFilterStatus] = useState<'ALL' | TodoItem['status']>('ALL');
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [priority, setPriority] = useState<TodoItem['priority']>('HIGH');
  const [dueDate, setDueDate] = useState('');
  const [notice, setNotice] = useState<string | null>(null);

  const loadTodos = useCallback(async () => {
    const res = await apiRequest<{ todos: TodoItem[] }>('/api/todos', { method: 'GET' });
    if (res.ok && res.data) {
      setTodos(res.data.todos);
    }
    setLoading(false);
  }, [apiRequest]);

  useEffect(() => {
    void loadTodos();
  }, [loadTodos]);

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    setNotice(null);
    const res = await apiRequest('/api/todos', {
      method: 'POST',
      body: JSON.stringify({ title, description, priority, dueDate: dueDate || undefined }),
    });
    if (res.ok) {
      setTitle('');
      setDescription('');
      setDueDate('');
      setNotice(isRtl ? 'کار جدید به فهرست شخصی اضافه شد.' : 'Personal task created.');
      await loadTodos();
    }
  };

  const handleStatusChange = async (id: string, status: TodoItem['status']) => {
    const res = await apiRequest(`/api/todos/${id}`, {
      method: 'PATCH',
      body: JSON.stringify({ status }),
    });
    if (res.ok) {
      await loadTodos();
    }
  };

  const handleDelete = async (id: string) => {
    const res = await apiRequest(`/api/todos/${id}`, { method: 'DELETE' });
    if (res.ok) {
      await loadTodos();
    }
  };

  const handleStartTimerForTodo = async (item: TodoItem) => {
    setNotice(null);
    const category = mapSourceToTimeCategory(item.sourceType);
    const res = await apiRequest('/api/timetracker/start', {
      method: 'POST',
      body: JSON.stringify({
        category,
        label: item.title,
        todoId: item.id,
        workOrderId: item.sourceType === 'WORK_ORDER' ? item.sourceRefId : undefined,
        projectTaskId: item.sourceType === 'PROJECT_TASK' ? item.sourceRefId : undefined,
        rmaTicketId: item.sourceType === 'RMA' ? item.sourceRefId : undefined,
      }),
    });
    if (res.ok) {
      setNotice(
        isRtl
          ? `تایمر زنده برای «${item.title}» در نوار پایین شروع شد.`
          : `Live stopwatch started for "${item.title}" in the bottom tracker bar.`
      );
      await loadTodos();
      onTimerStarted?.();
    }
  };

  const filtered = filterStatus === 'ALL' ? todos : todos.filter((t) => t.status === filterStatus);
  const openCount = todos.filter((t) => t.status !== 'DONE').length;
  const systemInjectedCount = todos.filter((t) => t.sourceType !== 'PERSONAL' && t.status !== 'DONE').length;

  return (
    <div className="space-y-6">
      {/* Header Summary Strip */}
      <div className="p-4 rounded-sm bg-[#0d1018] border border-[#ff7f41]/30 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2.5">
          <CheckSquare className="w-5 h-5 text-[#ff7f41] shrink-0" />
          <div>
            <h2 className="font-display text-base font-bold text-[#fbfbfb]">
              {isRtl ? 'میز کار هوشمند و فهرست کارهای روزانه (To-Do Hub)' : 'Smart Personal & System To-Do Hub'}
            </h2>
            <p className="text-xs text-[#8f7e74]">
              {isRtl
                ? 'کارهای شخصی + کارهای تزریق‌شده خودکار از دستورات تولید، R&D، کسری انبار و SLA با شروع تایمر تک‌لمسی.'
                : 'Personal checklists + auto-injected Work Orders, R&D Tasks, Low-Stock Alerts & Payment SLAs with 1-tap stopwatch.'}
            </p>
          </div>
        </div>
        <div className="flex items-center gap-3 font-mono text-xs">
          <span className="px-2.5 py-1 rounded-xs bg-white/6 text-[#fbfbfb]">
            {openCount} {isRtl ? 'باز' : 'OPEN'}
          </span>
          <span className="px-2.5 py-1 rounded-xs bg-[#c1552c]/20 text-[#ff7f41] inline-flex items-center gap-1">
            <Sparkles className="w-3.5 h-3.5" />
            {systemInjectedCount} {isRtl ? 'خودکار' : 'AUTO'}
          </span>
        </div>
      </div>

      {notice && (
        <div className="p-3 rounded-sm bg-emerald-500/12 border border-emerald-500/35 text-emerald-300 text-xs flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4 shrink-0" />
          <span>{notice}</span>
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Quick Create Personal Task */}
        <form
          onSubmit={handleCreate}
          className="lg:col-span-4 p-5 rounded-sm bg-[#0d0f16] border border-white/10 space-y-3.5 h-fit"
        >
          <div className="flex items-center gap-2">
            <Plus className="w-4 h-4 text-[#ff7f41]" />
            <h3 className="font-display text-sm font-bold text-[#fbfbfb]">
              {isRtl ? 'افزودن کار جدید' : 'Add Personal Task'}
            </h3>
          </div>

          <div>
            <label className="block text-[11px] text-[#c8bcb4] mb-1">
              {isRtl ? 'عنوان کار' : 'Task Title'}
            </label>
            <input
              type="text"
              required
              minLength={2}
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder={isRtl ? 'مثلاً: تست حرارتی برد سانتریفیوژ...' : 'e.g. Inspect batch #104 thermal soak...'}
              className="w-full bg-[#06070b] border border-white/15 focus:border-[#ff7f41] rounded-sm px-3 py-2 text-xs text-white focus:outline-none"
            />
          </div>

          <div>
            <label className="block text-[11px] text-[#c8bcb4] mb-1">
              {isRtl ? 'توضیحات (اختیاری)' : 'Details (Optional)'}
            </label>
            <textarea
              rows={2}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              className="w-full bg-[#06070b] border border-white/15 focus:border-[#ff7f41] rounded-sm px-3 py-2 text-xs text-white focus:outline-none"
            />
          </div>

          <div className="grid grid-cols-2 gap-2.5">
            <div>
              <label className="block text-[11px] text-[#c8bcb4] mb-1">
                {isRtl ? 'اولویت' : 'Priority'}
              </label>
              <select
                value={priority}
                onChange={(e) => setPriority(e.target.value as TodoItem['priority'])}
                className="w-full bg-[#06070b] border border-white/15 rounded-sm px-2.5 py-2 text-xs text-white"
              >
                <option value="URGENT">URGENT</option>
                <option value="HIGH">HIGH</option>
                <option value="MEDIUM">MEDIUM</option>
                <option value="LOW">LOW</option>
              </select>
            </div>
            <div>
              <label className="block text-[11px] text-[#c8bcb4] mb-1">
                {isRtl ? 'سررسید' : 'Due Date'}
              </label>
              <input
                type="date"
                value={dueDate}
                onChange={(e) => setDueDate(e.target.value)}
                className="w-full bg-[#06070b] border border-white/15 rounded-sm px-2.5 py-2 text-xs font-mono text-white"
              />
            </div>
          </div>

          <button
            type="submit"
            className="w-full py-2.5 bg-[#c1552c] hover:bg-[#d9531e] text-white text-xs font-bold rounded-sm cursor-pointer"
          >
            {isRtl ? 'ذخیره در فهرست کارها' : 'Create Task'}
          </button>
        </form>

        {/* Task List */}
        <div className="lg:col-span-8 p-5 rounded-sm bg-[#0d0f16] border border-white/10 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-1.5 flex-wrap">
              {(['ALL', 'TODO', 'IN_PROGRESS', 'BLOCKED', 'DONE'] as const).map((st) => (
                <button
                  key={st}
                  type="button"
                  onClick={() => setFilterStatus(st)}
                  className={`px-2.5 py-1 rounded-xs font-mono text-[11px] cursor-pointer transition-colors ${
                    filterStatus === st
                      ? 'bg-[#c1552c] text-white font-bold'
                      : 'bg-[#131722] text-[#8f7e74] hover:text-white'
                  }`}
                >
                  {st}
                </button>
              ))}
            </div>
            {loading && <span className="font-mono text-[11px] text-[#8f7e74]">SYNC...</span>}
          </div>

          {filtered.length === 0 ? (
            <div className="py-10 text-center text-xs text-[#8f7e74]">
              {isRtl ? 'هیچ کاری در این فیلتر وجود ندارد.' : 'No tasks in this view.'}
            </div>
          ) : (
            <div className="space-y-2.5">
              {filtered.map((item) => {
                const src = SOURCE_LABELS[item.sourceType] || SOURCE_LABELS.PERSONAL;
                return (
                  <div
                    key={item.id}
                    className={`p-3.5 rounded-sm bg-[#080a0f] border flex flex-col sm:flex-row sm:items-center justify-between gap-3 ${
                      item.status === 'DONE'
                        ? 'border-emerald-500/20 opacity-65'
                        : item.status === 'IN_PROGRESS'
                        ? 'border-[#ff7f41]/45'
                        : 'border-white/8'
                    }`}
                  >
                    <div className="space-y-1 min-w-0">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className={`font-mono text-[10px] font-bold px-2 py-0.5 rounded-xs ${src.color}`}>
                          {isRtl ? src.fa : src.en}
                        </span>
                        <span className={`font-mono text-[10px] px-1.5 py-0.5 rounded-xs border ${PRIORITY_COLORS[item.priority]}`}>
                          {item.priority}
                        </span>
                        {item.sourceRefId && (
                          <span className="font-mono text-[10px] text-[#8f7e74]">#{item.sourceRefId}</span>
                        )}
                      </div>
                      <div
                        className={`text-sm font-semibold ${
                          item.status === 'DONE' ? 'line-through text-[#8f7e74]' : 'text-[#fbfbfb]'
                        }`}
                      >
                        {item.title}
                      </div>
                      {item.description && (
                        <div className="text-xs text-[#8f7e74]">{item.description}</div>
                      )}
                      {item.dueDate && (
                        <div className="font-mono text-[10px] text-[#8f7e74] flex items-center gap-1">
                          <Clock className="w-3 h-3" />
                          <span>Due: {new Date(item.dueDate).toLocaleDateString()}</span>
                        </div>
                      )}
                    </div>

                    <div className="flex items-center gap-1.5 shrink-0 flex-wrap">
                      {item.status !== 'DONE' && (
                        <button
                          type="button"
                          onClick={() => handleStartTimerForTodo(item)}
                          className="px-2.5 py-1.5 bg-emerald-600 hover:bg-emerald-500 text-white text-[11px] font-bold rounded-xs inline-flex items-center gap-1 cursor-pointer"
                          title={isRtl ? 'شروع تایمر زنده' : 'Start Live Timer'}
                        >
                          <Play className="w-3 h-3" />
                          <span>{isRtl ? 'تایمر' : 'Timer'}</span>
                        </button>
                      )}

                      <select
                        value={item.status}
                        onChange={(e) => handleStatusChange(item.id, e.target.value as TodoItem['status'])}
                        className="bg-[#121622] border border-white/12 rounded-xs px-2 py-1.5 text-[11px] font-mono text-[#fbfbfb]"
                      >
                        <option value="TODO">TODO</option>
                        <option value="IN_PROGRESS">IN_PROGRESS</option>
                        <option value="BLOCKED">BLOCKED</option>
                        <option value="DONE">DONE</option>
                      </select>

                      {item.status === 'BLOCKED' && <AlertCircle className="w-4 h-4 text-amber-400" />}
                      {item.status === 'IN_PROGRESS' && <PauseCircle className="w-4 h-4 text-[#ff7f41]" />}

                      <button
                        type="button"
                        onClick={() => handleDelete(item.id)}
                        className="p-1.5 text-[#8f7e74] hover:text-red-400 cursor-pointer"
                        title={isRtl ? 'حذف' : 'Delete'}
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
