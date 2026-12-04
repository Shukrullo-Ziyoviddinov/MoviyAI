"use client";

import { useEffect, useRef, useState, type FormEvent } from "react";
import { GlobalModal } from "@/components/GlobalModal";
import { apiBaseUrl } from "@/lib/movies";

type Button = { key: number; text: string; url: string };
type Advertisement = {
  id: string;
  status: "uploading" | "queued" | "sending" | "completed" | "failed";
  sent: number;
  failed: number;
  error?: string;
};
const statusLabels: Record<Advertisement["status"], string> = {
  uploading: "Fayl saqlanmoqda",
  queued: "Navbatda",
  sending: "Yuborilmoqda",
  completed: "Yuborish yakunlandi",
  failed: "Yuborish to‘xtadi",
};
const fieldClass = "w-full rounded-lg border border-[#283c64] bg-[#101624] px-3 py-2 text-sm text-[#F3F4F6]";

function validateMedia(file: File | null) {
  if (!file) return "";
  const video = file.type === "video/mp4" || /\.mp4$/i.test(file.name);
  const image = ["image/jpeg", "image/png"].includes(file.type) || /\.(?:jpe?g|png)$/i.test(file.name);
  if ((!video && !image) || !file.size) return "JPG, PNG yoki MP4 formatidagi faylni tanlang.";
  const max = video ? 50 : 10;
  return file.size > max * 1_000_000 ? `Fayl hajmi ${max} MB dan oshmasligi kerak.` : "";
}

async function requestAdvertisement(id?: string, options?: RequestInit): Promise<Advertisement | null> {
  const token = window.localStorage.getItem("moviyai-admin-session");
  if (!token) throw new Error("Admin hisobiga qayta kiring.");
  const response = await fetch(`${apiBaseUrl}/api/admin/bot-advertisements${id ? `?id=${encodeURIComponent(id)}` : ""}`, {
    ...options,
    cache: "no-store",
    headers: { Authorization: `Bearer ${token}` },
  });
  const body = await response.json().catch(() => null);
  if (!response.ok || !body) throw new Error(body?.error ?? "Reklama serveriga ulanib bo‘lmadi. Qayta urinib ko‘ring.");
  return body.advertisement;
}

export function BotAdvertisementModal({ onClose }: { onClose: () => void }) {
  const [text, setText] = useState("");
  const [media, setMedia] = useState<File | null>(null);
  const [buttons, setButtons] = useState<Button[]>([]);
  const [confirm, setConfirm] = useState(false);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState("");
  const [statusError, setStatusError] = useState(false);
  const [advertisement, setAdvertisement] = useState<Advertisement | null>(null);
  const nextKey = useRef(0);
  const requestId = useRef("");
  const fileInput = useRef<HTMLInputElement>(null);
  const maxText = media ? 1024 : 4096;
  const mediaError = validateMedia(media);
  const busy = advertisement?.status === "queued" || advertisement?.status === "sending" || advertisement?.status === "uploading";

  useEffect(() => {
    const controller = new AbortController();
    let timer: ReturnType<typeof setTimeout>;
    async function refresh() {
      try {
        const next = await requestAdvertisement(advertisement?.id, { signal: controller.signal });
        if (controller.signal.aborted) return;
        setAdvertisement(next);
        setStatusError(false);
        if (next && ["uploading", "queued", "sending"].includes(next.status)) timer = setTimeout(refresh, 5000);
      } catch {
        if (controller.signal.aborted) return;
        setStatusError(true);
        timer = setTimeout(refresh, 10000);
      }
    }
    void refresh();
    return () => { controller.abort(); clearTimeout(timer); };
  }, [advertisement?.id, advertisement?.status]);

  function editDraft() {
    requestId.current = "";
    setConfirm(false);
    setError("");
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (sending || busy || mediaError || text.length > maxText || (!media && !text.trim())) return;
    if (!confirm) { setConfirm(true); return; }
    setSending(true);
    setError("");
    if (!requestId.current) {
      requestId.current = Array.from(crypto.getRandomValues(new Uint8Array(16)), byte => byte.toString(16).padStart(2, "0")).join("");
    }
    const body = new FormData();
    body.append("requestId", requestId.current);
    body.append("text", text);
    body.append("buttons", JSON.stringify(buttons.map(({ text, url }) => ({ text, url }))));
    if (media) body.append("media", media);
    try {
      const next = await requestAdvertisement(undefined, { method: "POST", body });
      if (!next) throw new Error("Reklama holatini olib bo‘lmadi. Qayta urinib ko‘ring.");
      setAdvertisement(next);
      setConfirm(false);
      requestId.current = "";
      if (next.status !== "failed") {
        setText("");
        setButtons([]);
        setMedia(null);
        if (fileInput.current) fileInput.current.value = "";
      }
    } catch (error) {
      setError(error instanceof Error ? error.message : "Reklama yuborilmadi.");
    } finally {
      setSending(false);
    }
  }

  return (
    <GlobalModal open title="Botga reklama yuborish" onClose={() => { if (!sending) onClose(); }}
      footer={
        <div className="flex flex-wrap items-center justify-end gap-3">
          {confirm && <button type="button" disabled={sending} onClick={() => setConfirm(false)} className="px-3 py-2 text-sm text-[#B5BED0]">Bekor qilish</button>}
          <button type="submit" form="bot-advertisement-form" disabled={sending || busy || Boolean(mediaError) || (!media && !text.trim()) || text.length > maxText}
            className="rounded-lg bg-[#1E4FD6] px-4 py-2 text-sm font-medium text-white disabled:opacity-50">
            {sending ? "Yuklanmoqda…" : confirm ? "Tasdiqlash va yuborish" : "Reklamani yuborish"}
          </button>
        </div>
      }
    >
      <form id="bot-advertisement-form" onSubmit={submit} className="space-y-4">
        <p className="text-sm text-[#B5BED0]">Reklama botga avval yozgan foydalanuvchilarga yuboriladi.</p>
        <fieldset disabled={sending || busy} className="space-y-4">
          <label className="block space-y-1 text-sm text-[#F3F4F6]">
            <span>Reklama matni</span>
            <textarea className={fieldClass} rows={4} maxLength={maxText} value={text}
              onChange={event => { editDraft(); setText(event.target.value); }} />
            <span className={`block text-xs ${text.length > maxText ? "text-red-300" : "text-[#B5BED0]"}`}>{text.length} / {maxText}</span>
          </label>
          <div className="space-y-1">
            <label className="block space-y-1 text-sm text-[#F3F4F6]">
              <span>Rasm yoki video (ixtiyoriy)</span>
              <input ref={fileInput} className={fieldClass} type="file" accept="image/jpeg,image/png,video/mp4,.jpg,.jpeg,.png,.mp4"
                aria-invalid={Boolean(mediaError)} aria-describedby={mediaError ? "bot-advertisement-media-error" : undefined}
                onChange={event => { editDraft(); setMedia(event.target.files?.[0] ?? null); }} />
              <span className="block text-xs text-[#B5BED0]">JPG yoki PNG, 10 MB gacha. MP4, 50 MB gacha.</span>
            </label>
            {mediaError && <p id="bot-advertisement-media-error" role="alert" className="text-sm text-red-300">{mediaError}</p>}
            {media && <button type="button" className="text-sm text-red-300" onClick={() => {
              editDraft();
              setMedia(null);
              if (fileInput.current) fileInput.current.value = "";
            }}>Faylni olib tashlash</button>}
          </div>
          <div className="space-y-2">
            {buttons.map((button, index) => (
              <fieldset key={button.key} className="space-y-2 rounded-lg border border-[#283c64] p-3">
                <legend className="px-1 text-sm text-[#B5BED0]">{index + 1}-tugma</legend>
                <label className="block space-y-1 text-sm text-[#F3F4F6]">
                  <span>Tugma nomi</span>
                  <input className={fieldClass} required maxLength={64} value={button.text}
                    onChange={event => { editDraft(); setButtons(buttons.map(row => row.key === button.key ? { ...row, text: event.target.value } : row)); }} />
                </label>
                <label className="block space-y-1 text-sm text-[#F3F4F6]">
                  <span>Tugma havolasi</span>
                  <input className={fieldClass} inputMode="url" required maxLength={2048} placeholder="https://sayt.uz"
                    value={button.url} onChange={event => { editDraft(); setButtons(buttons.map(row => row.key === button.key ? { ...row, url: event.target.value } : row)); }} />
                </label>
                <button type="button" className="text-sm text-red-300" onClick={() => {
                  editDraft();
                  setButtons(buttons.filter(row => row.key !== button.key));
                }}>Tugmani o‘chirish</button>
              </fieldset>
            ))}
            <button type="button" disabled={buttons.length >= 100}
              onClick={() => { editDraft(); setButtons([...buttons, { key: nextKey.current++, text: "", url: "" }]); }}
              className="rounded-lg border border-[#283c64] px-3 py-2 text-sm text-[#F3F4F6] disabled:opacity-50">+ Tugma qo‘shish</button>
          </div>
        </fieldset>
        {confirm && <p role="status" className="text-sm text-amber-300">Tasdiqlasangiz, reklama bot foydalanuvchilariga yuborish uchun navbatga qo‘yiladi.</p>}
        {advertisement && (
          <div role="status" className="space-y-1 rounded-lg border border-[#283c64] p-3 text-sm text-[#B5BED0]">
            <p className="font-medium text-[#F3F4F6]">{statusLabels[advertisement.status]}</p>
            <p>Yuborildi {advertisement.sent} ta · Yetkazilmadi {advertisement.failed} ta</p>
            {advertisement.error && <p className="text-red-300">{advertisement.error}</p>}
          </div>
        )}
        {statusError && <p role="status" className="text-sm text-amber-300">Yuborish holati vaqtincha olinmadi. Avtomatik qayta tekshiriladi.</p>}
        {error && <p role="alert" className="text-sm text-red-300">{error}</p>}
      </form>
    </GlobalModal>
  );
}
