import React, { useCallback, useEffect, useState } from 'react';
import {
  CheckCircle2,
  Image as ImageIcon,
  MessageSquare,
  Package,
  RefreshCw,
  Send,
  Truck,
} from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import type {
  CommsNotificationRecord,
  EntityThreadRecord,
  ShipmentRecord,
} from '../../types/auth';

interface Props {
  lang: 'fa' | 'en';
}

const CARRIERS: Array<{ id: ShipmentRecord['carrier']; fa: string; en: string }> = [
  { id: 'TIPAX', fa: 'تیپاکس (Tipax)', en: 'Tipax Express' },
  { id: 'CHAPAR', fa: 'چاپار (Chapar)', en: 'Chapar Courier' },
  { id: 'BARBARI', fa: 'باربری بین‌شهری', en: 'Barbari Freight' },
  { id: 'TEHRAN_PEYK', fa: 'پیک ویژه تهران', en: 'Tehran Peyk' },
];

export const CommsLogisticsView: React.FC<Props> = ({ lang }) => {
  const { apiRequest } = useAuth();
  const isFa = lang === 'fa';

  const [subTab, setSubTab] = useState<'logistics' | 'comms' | 'threads'>('logistics');
  const [shipments, setShipments] = useState<ShipmentRecord[]>([]);
  const [notifications, setNotifications] = useState<CommsNotificationRecord[]>([]);
  const [channels, setChannels] = useState<Record<string, boolean>>({});
  const [threads, setThreads] = useState<EntityThreadRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [feedback, setFeedback] = useState<string | null>(null);

  // New Shipment form
  const [shipForm, setShipForm] = useState({
    orderId: 'ORD-904',
    clientName: 'Tashakor Lab Systems',
    carrier: 'TIPAX' as ShipmentRecord['carrier'],
    trackingCode: '',
    boxCount: 2,
    destinationCity: 'Tehran',
    notes: '',
  });

  // New Comms Alert form
  const [alertForm, setAlertForm] = useState({
    channel: 'SMS' as CommsNotificationRecord['channel'],
    eventType: 'DAY4_DEPOSIT_WARNING',
    recipient: '+989127105662',
    refEntityId: 'ORD-906',
    messageFa: 'یادآوری روز چهارم: مهلت واریز ۵۰٪ پیش‌پرداخت سفارش تا ۲۴ ساعت آینده به پایان می‌رسد.',
    messageEn: 'Day-4 Deposit Warning: 50% prepayment window closes in 24h before auto-cancel.',
  });

  // New @mention Thread form
  const [threadForm, setThreadForm] = useState({
    entityType: 'RMA' as EntityThreadRecord['entity_type'],
    entityId: 'RMA-221',
    body: '@faez @karen ',
    photoUrl: '',
  });

  const loadAll = useCallback(async () => {
    setLoading(true);
    const [shipRes, commRes, thrRes] = await Promise.all([
      apiRequest<{ shipments: ShipmentRecord[] }>('/api/logistics/shipments'),
      apiRequest<{ notifications: CommsNotificationRecord[]; channels: Record<string, boolean> }>(
        '/api/comms/notifications'
      ),
      apiRequest<{ threads: EntityThreadRecord[] }>('/api/comms/threads'),
    ]);
    if (shipRes.ok && shipRes.data) setShipments(shipRes.data.shipments);
    if (commRes.ok && commRes.data) {
      setNotifications(commRes.data.notifications);
      setChannels(commRes.data.channels);
    }
    if (thrRes.ok && thrRes.data) setThreads(thrRes.data.threads);
    setLoading(false);
  }, [apiRequest]);

  useEffect(() => {
    void loadAll();
  }, [loadAll]);

  const handleCreateShipment = async (e: React.FormEvent) => {
    e.preventDefault();
    const res = await apiRequest<{ id: string }>('/api/logistics/shipments', {
      method: 'POST',
      body: JSON.stringify(shipForm),
    });
    if (res.ok) {
      setFeedback(isFa ? 'بارنامه ثبت و پیامک کد رهگیری ارسال شد.' : 'Waybill created and tracking SMS queued.');
      setShipForm((f) => ({ ...f, trackingCode: '', notes: '' }));
      void loadAll();
    } else {
      setFeedback(isFa ? res.errorFa || 'خطا' : res.errorEn || 'Error');
    }
  };

  const handleMarkDelivered = async (id: string) => {
    const res = await apiRequest(`/api/logistics/shipments/${id}`, {
      method: 'PATCH',
      body: JSON.stringify({ status: 'DELIVERED', deliveryPhotoUrl: '/pwa-512x512.png' }),
    });
    if (res.ok) {
      setFeedback(isFa ? `مرسوله ${id} به وضعیت تحویل‌شده تغییر یافت.` : `Shipment ${id} marked DELIVERED.`);
      void loadAll();
    }
  };

  const handleSendAlert = async (e: React.FormEvent) => {
    e.preventDefault();
    const res = await apiRequest<{ deliveryStatus: string }>('/api/comms/notify', {
      method: 'POST',
      body: JSON.stringify({ ...alertForm, refEntityType: 'SALES_ORDER' }),
    });
    if (res.ok && res.data) {
      setFeedback(
        isFa
          ? `پیام ${alertForm.channel} با وضعیت ${res.data.deliveryStatus} ثبت شد.`
          : `${alertForm.channel} alert logged (${res.data.deliveryStatus}).`
      );
      void loadAll();
    }
  };

  const handlePostThread = async (e: React.FormEvent) => {
    e.preventDefault();
    const res = await apiRequest<{ id: string; mentions: string[] }>('/api/comms/threads', {
      method: 'POST',
      body: JSON.stringify(threadForm),
    });
    if (res.ok) {
      setFeedback(
        isFa ? 'یادداشت ثبت شد و برای افراد منشن‌شده کار خودکار ایجاد گردید.' : 'Comment posted & @mention To-Dos created.'
      );
      setThreadForm((f) => ({ ...f, body: '', photoUrl: '' }));
      void loadAll();
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-xl font-black text-white">
            {isFa ? 'لجستیک سراسری ایران، پیام‌رسان‌ها و گفتگوهای خط تولید' : 'Iranian Logistics, Omnichannel Alerts & @Mention Threads'}
          </h2>
          <p className="text-xs text-slate-400">
            {isFa
              ? 'رهگیری تیپاکس، چاپار، باربری و پیک تهران + ارسال خودکار SMS / بله / تلگرام / واتساپ'
              : 'Tipax, Chapar, Barbari & Tehran Peyk waybills + Kavenegar/SMS.ir, Bale, Telegram & WhatsApp automation'}
          </p>
        </div>
        <button
          type="button"
          onClick={() => void loadAll()}
          className="inline-flex items-center gap-2 rounded-lg border border-white/10 bg-white/5 px-3 py-2 text-xs font-bold text-slate-200 hover:bg-white/10"
        >
          <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
          {isFa ? 'بروزرسانی' : 'Refresh'}
        </button>
      </div>

      {feedback && (
        <div className="rounded-xl border border-amber-500/30 bg-amber-500/10 px-4 py-2.5 text-xs font-semibold text-amber-200">
          {feedback}
        </div>
      )}

      <div className="flex flex-wrap gap-2 border-b border-white/10 pb-3">
        {(
          [
            { id: 'logistics', icon: Truck, fa: `بارنامه و لجستیک (${shipments.length})`, en: `Waybill Logistics (${shipments.length})` },
            { id: 'comms', icon: Send, fa: `پیام‌رسان و SMS (${notifications.length})`, en: `SMS & Messengers (${notifications.length})` },
            { id: 'threads', icon: MessageSquare, fa: `یادداشت @منشن و عکس (${threads.length})`, en: `@Mention & Photo Threads (${threads.length})` },
          ] as const
        ).map((t) => (
          <button
            key={t.id}
            type="button"
            onClick={() => setSubTab(t.id)}
            className={`inline-flex items-center gap-2 rounded-lg px-4 py-2 text-xs font-bold transition ${
              subTab === t.id
                ? 'bg-[#c1552c] text-white'
                : 'border border-white/10 bg-[#0d1018] text-slate-300 hover:bg-white/5'
            }`}
          >
            <t.icon className="h-3.5 w-3.5" />
            {isFa ? t.fa : t.en}
          </button>
        ))}
      </div>

      {subTab === 'logistics' && (
        <div className="grid gap-6 lg:grid-cols-12">
          <form
            onSubmit={handleCreateShipment}
            className="space-y-3 rounded-2xl border border-white/10 bg-[#0d1018] p-4 lg:col-span-4"
          >
            <h3 className="text-sm font-black text-white">
              {isFa ? 'ثبت ارسال و کد رهگیری جدید' : 'Dispatch New Waybill'}
            </h3>
            <div className="grid grid-cols-2 gap-2">
              <input
                value={shipForm.orderId}
                onChange={(e) => setShipForm({ ...shipForm, orderId: e.target.value })}
                placeholder="ORD-904"
                className="rounded-lg border border-white/10 bg-[#06070b] px-3 py-2 text-xs text-white"
                required
              />
              <input
                type="number"
                min={1}
                value={shipForm.boxCount}
                onChange={(e) => setShipForm({ ...shipForm, boxCount: Number(e.target.value) })}
                placeholder="Boxes"
                className="rounded-lg border border-white/10 bg-[#06070b] px-3 py-2 text-xs text-white"
              />
            </div>
            <input
              value={shipForm.clientName}
              onChange={(e) => setShipForm({ ...shipForm, clientName: e.target.value })}
              placeholder={isFa ? 'نام شرکت VIP OEM' : 'VIP OEM Client'}
              className="w-full rounded-lg border border-white/10 bg-[#06070b] px-3 py-2 text-xs text-white"
              required
            />
            <select
              value={shipForm.carrier}
              onChange={(e) => setShipForm({ ...shipForm, carrier: e.target.value as ShipmentRecord['carrier'] })}
              className="w-full rounded-lg border border-white/10 bg-[#06070b] px-3 py-2 text-xs text-white"
            >
              {CARRIERS.map((c) => (
                <option key={c.id} value={c.id}>
                  {isFa ? c.fa : c.en}
                </option>
              ))}
            </select>
            <div className="grid grid-cols-2 gap-2">
              <input
                value={shipForm.trackingCode}
                onChange={(e) => setShipForm({ ...shipForm, trackingCode: e.target.value })}
                placeholder={isFa ? 'کد رهگیری (TPX-...)' : 'Tracking Code'}
                className="rounded-lg border border-white/10 bg-[#06070b] px-3 py-2 text-xs text-white font-mono"
                required
              />
              <input
                value={shipForm.destinationCity}
                onChange={(e) => setShipForm({ ...shipForm, destinationCity: e.target.value })}
                placeholder={isFa ? 'شهر مقصد' : 'City'}
                className="rounded-lg border border-white/10 bg-[#06070b] px-3 py-2 text-xs text-white"
                required
              />
            </div>
            <input
              value={shipForm.notes}
              onChange={(e) => setShipForm({ ...shipForm, notes: e.target.value })}
              placeholder={isFa ? 'توضیحات بسته‌بندی / اسپیسر ۱۰ میلی‌متری' : 'Packing notes / ESD foam'}
              className="w-full rounded-lg border border-white/10 bg-[#06070b] px-3 py-2 text-xs text-white"
            />
            <button
              type="submit"
              className="w-full rounded-lg bg-[#c1552c] py-2.5 text-xs font-black text-white hover:bg-[#ff7f41]"
            >
              {isFa ? 'ثبت بارنامه + ارسال SMS رهگیری' : 'Dispatch Waybill + Send SMS'}
            </button>
          </form>

          <div className="space-y-3 lg:col-span-8">
            {shipments.map((s) => (
              <div
                key={s.id}
                className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-white/10 bg-[#0d1018] p-4"
              >
                <div className="space-y-1">
                  <div className="flex items-center gap-2">
                    <span className="rounded bg-[#c1552c]/20 px-2 py-0.5 font-mono text-[11px] font-bold text-[#ff7f41]">
                      {s.carrier}
                    </span>
                    <span className="font-mono text-xs font-black text-white">{s.tracking_code}</span>
                    <span className="text-xs text-slate-400">· {s.order_id}</span>
                  </div>
                  <p className="text-sm font-bold text-slate-100">
                    {s.client_name} — {s.destination_city} ({s.box_count} {isFa ? 'کارتن' : 'boxes'})
                  </p>
                  {s.notes && <p className="text-xs text-slate-400">{s.notes}</p>}
                </div>
                <div className="flex items-center gap-2">
                  <span
                    className={`rounded-md px-2.5 py-1 text-[11px] font-black ${
                      s.status === 'DELIVERED'
                        ? 'bg-emerald-500/20 text-emerald-300'
                        : s.status === 'IN_TRANSIT'
                          ? 'bg-sky-500/20 text-sky-300'
                          : 'bg-amber-500/20 text-amber-300'
                    }`}
                  >
                    {s.status}
                  </span>
                  {s.status !== 'DELIVERED' && (
                    <button
                      type="button"
                      onClick={() => void handleMarkDelivered(s.id)}
                      className="inline-flex items-center gap-1 rounded-lg bg-emerald-600/20 px-3 py-1.5 text-xs font-bold text-emerald-300 hover:bg-emerald-600/30"
                    >
                      <CheckCircle2 className="h-3.5 w-3.5" />
                      {isFa ? 'تایید تحویل' : 'Confirm Delivery'}
                    </button>
                  )}
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {subTab === 'comms' && (
        <div className="grid gap-6 lg:grid-cols-12">
          <form
            onSubmit={handleSendAlert}
            className="space-y-3 rounded-2xl border border-white/10 bg-[#0d1018] p-4 lg:col-span-5"
          >
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-black text-white">
                {isFa ? 'ارسال اعلان خودکار به مشتری VIP' : 'Dispatch Omnichannel VIP Alert'}
              </h3>
              <div className="flex gap-1">
                {(['SMS', 'BALE', 'TELEGRAM', 'WHATSAPP'] as const).map((ch) => (
                  <span
                    key={ch}
                    className={`rounded px-1.5 py-0.5 text-[10px] font-bold ${
                      channels[ch] ? 'bg-emerald-500/20 text-emerald-300' : 'bg-white/5 text-slate-400'
                    }`}
                  >
                    {ch}
                  </span>
                ))}
              </div>
            </div>

            <div className="grid grid-cols-2 gap-2">
              <select
                value={alertForm.channel}
                onChange={(e) =>
                  setAlertForm({ ...alertForm, channel: e.target.value as CommsNotificationRecord['channel'] })
                }
                className="rounded-lg border border-white/10 bg-[#06070b] px-3 py-2 text-xs text-white"
              >
                <option value="SMS">Kavenegar / SMS.ir</option>
                <option value="BALE">Bale Webhook</option>
                <option value="TELEGRAM">Telegram Bot</option>
                <option value="WHATSAPP">WhatsApp Webhook</option>
              </select>
              <select
                value={alertForm.eventType}
                onChange={(e) => setAlertForm({ ...alertForm, eventType: e.target.value })}
                className="rounded-lg border border-white/10 bg-[#06070b] px-3 py-2 text-xs text-white"
              >
                <option value="ORDER_ACCEPTED">Order Accepted</option>
                <option value="DAY4_DEPOSIT_WARNING">Day-4 Deposit Warning</option>
                <option value="DAY8_BALANCE_REMINDER">Day-8 Balance Reminder</option>
                <option value="DISPATCHED_WAYBILL">Dispatched Waybill</option>
              </select>
            </div>

            <div className="grid grid-cols-2 gap-2">
              <input
                value={alertForm.recipient}
                onChange={(e) => setAlertForm({ ...alertForm, recipient: e.target.value })}
                placeholder="+98912..."
                className="rounded-lg border border-white/10 bg-[#06070b] px-3 py-2 text-xs text-white font-mono"
                required
              />
              <input
                value={alertForm.refEntityId}
                onChange={(e) => setAlertForm({ ...alertForm, refEntityId: e.target.value })}
                placeholder="ORD-906"
                className="rounded-lg border border-white/10 bg-[#06070b] px-3 py-2 text-xs text-white font-mono"
              />
            </div>

            <textarea
              rows={2}
              value={alertForm.messageFa}
              onChange={(e) => setAlertForm({ ...alertForm, messageFa: e.target.value })}
              className="w-full rounded-lg border border-white/10 bg-[#06070b] p-2.5 text-xs text-white"
              required
            />
            <textarea
              rows={2}
              value={alertForm.messageEn}
              onChange={(e) => setAlertForm({ ...alertForm, messageEn: e.target.value })}
              className="w-full rounded-lg border border-white/10 bg-[#06070b] p-2.5 text-xs text-white"
              required
            />
            <button
              type="submit"
              className="w-full rounded-lg bg-[#c1552c] py-2.5 text-xs font-black text-white hover:bg-[#ff7f41]"
            >
              {isFa ? 'ارسال اعلان' : 'Dispatch Alert'}
            </button>
          </form>

          <div className="space-y-3 lg:col-span-7">
            {notifications.map((n) => (
              <div key={n.id} className="rounded-2xl border border-white/10 bg-[#0d1018] p-4">
                <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                  <div className="flex items-center gap-2">
                    <span className="rounded bg-white/10 px-2 py-0.5 font-mono font-bold text-[#ff7f41]">
                      {n.channel}
                    </span>
                    <span className="font-bold text-white">{n.event_type}</span>
                    <span className="font-mono text-slate-400">{n.recipient}</span>
                  </div>
                  <span className="rounded bg-emerald-500/15 px-2 py-0.5 text-[10px] font-bold text-emerald-300">
                    {n.delivery_status}
                  </span>
                </div>
                <p className="mt-2 text-xs text-slate-200">{isFa ? n.message_fa : n.message_en}</p>
                {n.provider_note && <p className="mt-1 text-[11px] text-slate-500">{n.provider_note}</p>}
              </div>
            ))}
          </div>
        </div>
      )}

      {subTab === 'threads' && (
        <div className="grid gap-6 lg:grid-cols-12">
          <form
            onSubmit={handlePostThread}
            className="space-y-3 rounded-2xl border border-white/10 bg-[#0d1018] p-4 lg:col-span-4"
          >
            <h3 className="text-sm font-black text-white">
              {isFa ? 'ثبت یادداشت و عکس برد معیوب / سفارش' : 'Post Internal @Mention & Photo Note'}
            </h3>
            <div className="grid grid-cols-2 gap-2">
              <select
                value={threadForm.entityType}
                onChange={(e) =>
                  setThreadForm({ ...threadForm, entityType: e.target.value as EntityThreadRecord['entity_type'] })
                }
                className="rounded-lg border border-white/10 bg-[#06070b] px-3 py-2 text-xs text-white"
              >
                <option value="RMA">RMA Ticket</option>
                <option value="SALES_ORDER">Sales Order</option>
                <option value="WORK_ORDER">Work Order</option>
              </select>
              <input
                value={threadForm.entityId}
                onChange={(e) => setThreadForm({ ...threadForm, entityId: e.target.value })}
                placeholder="RMA-221"
                className="rounded-lg border border-white/10 bg-[#06070b] px-3 py-2 text-xs text-white font-mono"
                required
              />
            </div>
            <textarea
              rows={3}
              value={threadForm.body}
              onChange={(e) => setThreadForm({ ...threadForm, body: e.target.value })}
              placeholder="@faez @karen ..."
              className="w-full rounded-lg border border-white/10 bg-[#06070b] p-2.5 text-xs text-white"
              required
            />
            <div className="flex items-center gap-2 rounded-lg border border-white/10 bg-[#06070b] px-3 py-2">
              <ImageIcon className="h-4 w-4 text-slate-500" />
              <input
                value={threadForm.photoUrl}
                onChange={(e) => setThreadForm({ ...threadForm, photoUrl: e.target.value })}
                placeholder={isFa ? 'آدرس عکس برد (اختیاری)' : 'Board photo URL (optional)'}
                className="w-full bg-transparent text-xs text-white outline-none"
              />
            </div>
            <button
              type="submit"
              className="w-full rounded-lg bg-[#c1552c] py-2.5 text-xs font-black text-white hover:bg-[#ff7f41]"
            >
              {isFa ? 'ثبت یادداشت و منشن تیم' : 'Post & Notify @Mentions'}
            </button>
          </form>

          <div className="space-y-3 lg:col-span-8">
            {threads.map((th) => (
              <div key={th.id} className="rounded-2xl border border-white/10 bg-[#0d1018] p-4">
                <div className="flex items-center justify-between text-xs">
                  <div className="flex items-center gap-2">
                    <Package className="h-3.5 w-3.5 text-[#ff7f41]" />
                    <span className="font-mono font-bold text-amber-300">
                      {th.entity_type} #{th.entity_id}
                    </span>
                    <span className="font-bold text-white">{th.author_name}</span>
                  </div>
                  <span className="text-[11px] text-slate-500">{th.created_at.slice(0, 16).replace('T', ' ')}</span>
                </div>
                <p className="mt-2 text-xs leading-relaxed text-slate-200">{th.body}</p>
                {th.photo_url && /^(https?:\/\/|\/(?!\/))/i.test(th.photo_url.trim()) && (
                  <img
                    src={th.photo_url.trim()}
                    alt="Attachment"
                    className="mt-3 h-24 w-24 rounded-lg border border-white/10 object-cover"
                  />
                )}
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
};
