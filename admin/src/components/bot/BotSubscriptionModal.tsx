"use client";

import { useEffect, useRef, useState, type FormEvent } from "react";
import { GlobalModal } from "@/components/GlobalModal";
import { apiBaseUrl } from "@/lib/movies";

type Channel = { url: string; chatId: string; title?: string };
type Settings = { channels: Channel[]; revision: string };
type ChannelRow = Channel & { key: number };
const fieldClass = "w-full rounded-lg border border-[#283c64] bg-[#101624] px-3 py-2 text-sm text-[#F3F4F6]";

async function requestSettings(options: RequestInit): Promise<Settings> {
  const token = window.localStorage.getItem("moviyai-admin-session");
  if (!token) throw new Error("Admin hisobiga qayta kiring.");
  const response = await fetch(`${apiBaseUrl}/api/admin/bot-subscriptions`, {
    ...options,
    cache: "no-store",
    headers: {
      Authorization: `Bearer ${token}`,
      ...(options.body ? { "Content-Type": "application/json" } : {}),
    },
  });
  const body = await response.json().catch(() => null);
  if (!response.ok || !body) {
    throw new Error(response.status < 500 && body?.error ? body.error : "So‘rov bajarilmadi. Qayta urinib ko‘ring.");
  }
  return body;
}

export function BotSubscriptionModal({ onClose }: { onClose: () => void }) {
  const [channels, setChannels] = useState<ChannelRow[]>([]);
  const [revision, setRevision] = useState<string | null>(null);
  const [loadAttempt, setLoadAttempt] = useState(0);
  const [dirty, setDirty] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [saved, setSaved] = useState(false);
  const nextKey = useRef(0);

  useEffect(() => {
    const controller = new AbortController();
    void requestSettings({ signal: controller.signal }).then(settings => {
      if (controller.signal.aborted) return;
      setChannels(settings.channels.map((channel, key) => ({ ...channel, key })));
      nextKey.current = settings.channels.length;
      setRevision(settings.revision);
    }).catch((error: Error) => {
      if (!controller.signal.aborted) setError(error.message);
    });
    return () => controller.abort();
  }, [loadAttempt]);

  function changeChannels(next: ChannelRow[]) {
    setChannels(next);
    setDirty(true);
    setError("");
    setSaved(false);
  }

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (revision === null || saving || !dirty) return;
    setSaving(true);
    setError("");
    try {
      const settings = await requestSettings({
        method: "PUT",
        body: JSON.stringify({ channels: channels.map(({ url, chatId }) => ({ url, chatId })), revision }),
      });
      setChannels(settings.channels.map((channel, key) => ({ ...channel, key })));
      nextKey.current = settings.channels.length;
      setRevision(settings.revision);
      setDirty(false);
      setSaved(true);
    } catch (error) {
      setError(error instanceof Error ? error.message : "Kanallar saqlanmadi.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <GlobalModal open title="Bot obuna kanali" onClose={() => { if (!saving) onClose(); }}
      footer={
        <div className="flex flex-wrap items-center justify-between gap-3">
          <button type="button" disabled={revision === null || saving || channels.length >= 10}
            onClick={() => changeChannels([...channels, { key: nextKey.current++, url: "", chatId: "" }])}
            className="rounded-lg border border-[#283c64] px-3 py-2 text-sm text-[#F3F4F6] disabled:opacity-50">
            + Kanal qo‘shish
          </button>
          <button type="submit" form="bot-subscription-form" disabled={!dirty || saving}
            className="rounded-lg bg-[#1E4FD6] px-4 py-2 text-sm font-medium text-white disabled:opacity-50">
            {saving ? "Saqlanmoqda…" : "Saqlash"}
          </button>
        </div>
      }
    >
      <form id="bot-subscription-form" onSubmit={save} className="space-y-3">
        <p className="text-sm text-[#B5BED0]">Botni har bir kanalga administrator qilib qo‘shing. Ro‘yxat bo‘sh bo‘lsa, botdan obunasiz foydalanish mumkin.</p>
        {revision === null && !error && <p role="status" className="text-sm text-[#B5BED0]">Kanallar yuklanmoqda…</p>}
        {revision !== null && !channels.length && <p className="text-sm text-[#B5BED0]">Majburiy obuna kanallari yo‘q.</p>}
        {channels.map((channel, index) => {
          const privateChannel = /^(?:https:\/\/)?t\.me\/(?:\+|joinchat\/)/i.test(channel.url.trim());
          return (
            <fieldset key={channel.key} disabled={saving} className="space-y-2 rounded-lg border border-[#283c64] p-3">
              <legend className="px-1 text-sm text-[#B5BED0]">{channel.title || "Telegram kanali"}</legend>
              <label className="block space-y-1 text-sm text-[#F3F4F6]">
                <span>Kanal havolasi</span>
                <input className={fieldClass} inputMode="url" required placeholder="t.me/kanal"
                  value={channel.url} onChange={event => changeChannels(channels.map((row, position) =>
                    position === index ? { ...row, title: undefined, url: event.target.value } : row))} />
              </label>
              {privateChannel && (
                <label className="block space-y-1 text-sm text-[#F3F4F6]">
                  <span>Yopiq kanal ID raqami</span>
                  <input className={fieldClass} required pattern="-100[0-9]{4,16}" placeholder="-1001234567890"
                    value={channel.chatId} onChange={event => changeChannels(channels.map((row, position) =>
                      position === index ? { ...row, title: undefined, chatId: event.target.value } : row))} />
                  <span className="block text-xs text-[#B5BED0]">Taklif havolasi aynan shu kanalga tegishli bo‘lishi kerak.</span>
                </label>
              )}
              <button type="button" onClick={() => changeChannels(channels.filter(row => row.key !== channel.key))}
                className="rounded-md px-2 py-1 text-sm text-red-300 hover:bg-red-950">
                O‘chirish
              </button>
            </fieldset>
          );
        })}
        {error && <p role="alert" className="text-sm text-red-300">{error}</p>}
        {revision === null && error && (
          <button type="button" className="text-sm text-blue-300" onClick={() => { setError(""); setLoadAttempt(loadAttempt + 1); }}>
            Qayta yuklash
          </button>
        )}
        {saved && <p role="status" className="text-sm text-green-300">Kanallar saqlandi.</p>}
      </form>
    </GlobalModal>
  );
}
