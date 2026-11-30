"use client";

import { useRef, useState } from "react";
import { BookmarkIcon, ChatBubbleIcon, GalleryIcon, SearchIcon } from "@/components/icons";
import { DataManageRow } from "@/components/settings/DataManageRow";
import { SettingsHeader } from "@/components/settings/SettingsHeader";
import { useTheme } from "@/components/theme/theme-state";
import { useT } from "@/i18n/useT";
import { useChat } from '@/components/chat/chat-state';
import { useAuth } from '@/components/auth/auth-state';
import { DataManageConfirmModal } from '@/components/settings/DataManageConfirmModal';
import { clearSearchHistory } from '@/api/media-search';
import { clearWishlistMovies } from '@/api/wishlist';

const ACTION_META = [
  {
    key: "chats",
    titleKey: "dataManage.chatsTitle",
    subtitleKey: "dataManage.chatsSub",
    modalTitleKey: "dataManage.chatsModalTitle",
    modalBodyKey: "dataManage.chatsModalBody",
    Icon: ChatBubbleIcon,
    iconColor: "#F87171",
    iconBg: "rgba(239, 68, 68, 0.16)",
  },
  {
    key: "searches",
    titleKey: "dataManage.searchesTitle",
    subtitleKey: "dataManage.searchesSub",
    modalTitleKey: "dataManage.searchesModalTitle",
    modalBodyKey: "dataManage.searchesModalBody",
    Icon: SearchIcon,
    iconColor: "#60A5FA",
    iconBg: "rgba(37, 99, 235, 0.18)",
  },
  {
    key: "media",
    titleKey: "dataManage.mediaTitle",
    subtitleKey: "dataManage.mediaSub",
    modalTitleKey: "dataManage.mediaModalTitle",
    modalBodyKey: "dataManage.mediaModalBody",
    Icon: GalleryIcon,
    iconColor: "#A78BFA",
    iconBg: "rgba(109, 40, 217, 0.18)",
  },
  {
    key: "favorites",
    titleKey: "dataManage.favoritesTitle",
    subtitleKey: "dataManage.favoritesSub",
    modalTitleKey: "dataManage.favoritesModalTitle",
    modalBodyKey: "dataManage.favoritesModalBody",
    Icon: BookmarkIcon,
    iconColor: "#F472B6",
    iconBg: "rgba(244, 114, 182, 0.16)",
  },
] as const;

export default function DataManagePage() {
  const { colors } = useTheme();
  const t = useT();
  const [ask, setAsk] = useState<(typeof ACTION_META)[number] | null>(null);
  const [failed, setFailed] = useState(false);
  const [askOwner, setAskOwner] = useState<string | null>(null);
  const [clearingRemote, setClearingRemote] = useState(false);
  const remoteLock = useRef(false);
  const chat = useChat(), { profile, openAuthModal } = useAuth();
  const busy = clearingRemote || chat.sending || chat.loading || !!chat.deletingId || !!chat.pinningId;
  async function clearChats() {
    if (busy || !profile || askOwner !== profile.id) return;
    setFailed(false);
    if (await chat.deleteAllConversations()) setAsk(null); else setFailed(true);
  }
  async function clearSearches() {
    if (busy || remoteLock.current || !profile || askOwner !== profile.id) return;
    remoteLock.current = true; setClearingRemote(true); setFailed(false);
    try { await clearSearchHistory(); setAsk(null); }
    catch { setFailed(true); }
    finally { remoteLock.current = false; setClearingRemote(false); }
  }
  async function clearMedia() {
    if (busy || !profile || askOwner !== profile.id) return;
    setFailed(false);
    if (await chat.deleteUserUploads()) setAsk(null); else setFailed(true);
  }
  async function clearFavorites() {
    if (busy || remoteLock.current || !profile || askOwner !== profile.id) return;
    remoteLock.current = true; setClearingRemote(true); setFailed(false);
    try { await clearWishlistMovies(); setAsk(null); }
    catch { setFailed(true); }
    finally { remoteLock.current = false; setClearingRemote(false); }
  }

  return (
    <div
      className="no-scrollbar h-full overflow-y-auto"
      style={{
        backgroundColor: colors.bg,
        paddingTop: "calc(var(--tg-chrome, 0px) + var(--tg-safe-pad, max(10px, env(safe-area-inset-top))))",
        paddingBottom: "max(24px, env(safe-area-inset-bottom))",
      }}
    >
      <SettingsHeader title={t("dataManage.title")} subtitle={t("dataManage.subtitle")} />
      <div className="mt-5 flex flex-col gap-3 px-4">
        {ACTION_META.map((item) => (
          <DataManageRow
            key={item.key}
            title={t(item.titleKey)}
            subtitle={t(item.subtitleKey)}
            Icon={item.Icon}
            iconColor={item.iconColor}
            iconBg={item.iconBg}
            onPress={() => { if (busy) return; if (!profile) { openAuthModal(); return; } setAskOwner(profile.id); setFailed(false); setAsk(item); }}
          />
        ))}
      </div>
      {ask && profile && askOwner === profile.id && <DataManageConfirmModal
        title={t(ask.modalTitleKey)} message={t(ask.key === 'media' ? 'dataManage.userMediaModalBody' : ask.modalBodyKey)}
        busy={busy} error={failed ? t(ask.key === 'media' ? 'dataManage.mediaError' : ask.key === 'searches' ? 'mediaSearch.historyError' : ask.key === 'favorites' ? 'dataManage.favoritesError' : 'savedConversations.error') : undefined}
        onCancel={() => setAsk(null)} onConfirm={() => { void (ask.key === 'chats' ? clearChats() : ask.key === 'searches' ? clearSearches() : ask.key === 'media' ? clearMedia() : clearFavorites()); }} />}
    </div>
  );
}
