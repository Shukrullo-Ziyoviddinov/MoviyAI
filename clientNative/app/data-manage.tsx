import {
  BookmarkIcon,
  ChatBubbleIcon,
  ChevronLeftIcon,
  GalleryIcon,
  SearchIcon,
} from '@/components/icons';
import { DataManageRow } from '@/components/settings/DataManageRow';
import { useTheme } from '@/src/stores/useThemeStore';
import { useChatStore } from '@/src/stores/useChatStore';
import { useAuthStore } from '@/src/stores/useAuthStore';
import { DataManageConfirmModal } from '@/components/settings/DataManageConfirmModal';
import { useWishlistStore } from '@/src/stores/useWishlistStore';
import { router } from 'expo-router';
import { useRef, useState, type ComponentType } from 'react';
import { clearSearchHistory } from '@/src/api/media-search';
import { useTranslation } from 'react-i18next';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

type ActionKey = 'chats' | 'searches' | 'media' | 'favorites';

const ACTIONS: {
  key: ActionKey;
  titleKey: string;
  subtitleKey: string;
  modalTitleKey: string;
  modalBodyKey: string;
  Icon: ComponentType<{ size?: number; color?: string }>;
  iconColor: string;
  iconBg: string;
}[] = [
  {
    key: 'chats',
    titleKey: 'dataManage.chatsTitle',
    subtitleKey: 'dataManage.chatsSub',
    modalTitleKey: 'dataManage.chatsModalTitle',
    modalBodyKey: 'dataManage.chatsModalBody',
    Icon: ChatBubbleIcon,
    iconColor: '#F87171',
    iconBg: 'rgba(239, 68, 68, 0.16)',
  },
  {
    key: 'searches',
    titleKey: 'dataManage.searchesTitle',
    subtitleKey: 'dataManage.searchesSub',
    modalTitleKey: 'dataManage.searchesModalTitle',
    modalBodyKey: 'dataManage.searchesModalBody',
    Icon: SearchIcon,
    iconColor: '#FBBF24',
    iconBg: 'rgba(245, 158, 11, 0.16)',
  },
  {
    key: 'media',
    titleKey: 'dataManage.mediaTitle',
    subtitleKey: 'dataManage.mediaSub',
    modalTitleKey: 'dataManage.mediaModalTitle',
    modalBodyKey: 'dataManage.mediaModalBody',
    Icon: GalleryIcon,
    iconColor: '#A78BFA',
    iconBg: 'rgba(109, 40, 217, 0.18)',
  },
  {
    key: 'favorites',
    titleKey: 'dataManage.favoritesTitle',
    subtitleKey: 'dataManage.favoritesSub',
    modalTitleKey: 'dataManage.favoritesModalTitle',
    modalBodyKey: 'dataManage.favoritesModalBody',
    Icon: BookmarkIcon,
    iconColor: '#F472B6',
    iconBg: 'rgba(219, 39, 119, 0.16)',
  },
];

export default function DataManageScreen() {
  const { t } = useTranslation();
  const { colors } = useTheme();
  const insets = useSafeAreaInsets();
  const [active, setActive] = useState<ActionKey | null>(null);
  const [failed, setFailed] = useState(false);
  const [askOwner, setAskOwner] = useState<string | null>(null);
  const [clearingRemote, setClearingRemote] = useState(false);
  const remoteLock = useRef(false);
  const chat = useChatStore(state => state), profile = useAuthStore(state => state.profile), requireAuth = useAuthStore(state => state.requireAuth);
  const clearWishlist = useWishlistStore(state => state.clearAll);
  const busy = clearingRemote || chat.sending || chat.loading || !!chat.deletingId || !!chat.pinningId;
  async function clearChats() {
    if (busy || !profile || askOwner !== profile.id) return;
    setFailed(false);
    if (await chat.deleteAllConversations()) setActive(null); else setFailed(true);
  }
  async function clearSearches() {
    if (busy || remoteLock.current || !profile || askOwner !== profile.id) return;
    remoteLock.current = true; setClearingRemote(true); setFailed(false);
    try { await clearSearchHistory(); setActive(null); }
    catch { setFailed(true); }
    finally { remoteLock.current = false; setClearingRemote(false); }
  }
  async function clearMedia() {
    if (busy || !profile || askOwner !== profile.id) return;
    setFailed(false);
    if (await chat.deleteUserUploads()) setActive(null); else setFailed(true);
  }
  async function clearFavorites() {
    if (busy || remoteLock.current || !profile || askOwner !== profile.id) return;
    remoteLock.current = true; setClearingRemote(true); setFailed(false);
    try { await clearWishlist(); setActive(null); }
    catch { setFailed(true); }
    finally { remoteLock.current = false; setClearingRemote(false); }
  }

  const current = ACTIONS.find((a) => a.key === active) ?? null;


  return (
    <View style={[styles.root, { backgroundColor: colors.bg }]}>
      <ScrollView
        style={styles.scroll}
        contentContainerStyle={[
          styles.content,
          {
            paddingTop: insets.top + 10,
            paddingBottom: Math.max(insets.bottom, 28),
          },
        ]}
        showsVerticalScrollIndicator={false}
      >
        <View style={styles.header}>
          <Pressable
            style={[
              styles.backBtn,
              { backgroundColor: colors.panelSoft, borderColor: colors.borderSoft },
            ]}
            onPress={() => router.back()}
          >
            <ChevronLeftIcon size={20} color={colors.icon} />
          </Pressable>
          <Text style={[styles.title, { color: colors.text }]}>
            {t('dataManage.title')}
          </Text>
          <Text style={[styles.subtitle, { color: colors.textMuted }]}>
            {t('dataManage.subtitle')}
          </Text>
        </View>

        <View style={styles.list}>
          {ACTIONS.map((action) => (
            <DataManageRow
              key={action.key}
              title={t(action.titleKey)}
              subtitle={t(action.subtitleKey)}
              Icon={action.Icon}
              iconColor={action.iconColor}
              iconBg={action.iconBg}
              onPress={() => { if (busy) return; if (!requireAuth('profile')) return; setAskOwner(profile?.id ?? null); setFailed(false); setActive(action.key); }}
            />
          ))}
        </View>
      </ScrollView>

      {current && profile && askOwner === profile.id && <DataManageConfirmModal
        title={t(current.modalTitleKey)} message={t(current.key === 'media' ? 'dataManage.userMediaModalBody' : current.modalBodyKey)}
        busy={busy} error={failed ? t(current.key === 'media' ? 'dataManage.mediaError' : current.key === 'searches' ? 'mediaSearch.historyError' : current.key === 'favorites' ? 'dataManage.favoritesError' : 'savedConversations.error') : undefined}
        onCancel={() => setActive(null)} onConfirm={() => { void (current.key === 'chats' ? clearChats() : current.key === 'searches' ? clearSearches() : current.key === 'media' ? clearMedia() : clearFavorites()); }} />}
    </View>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
  },
  scroll: {
    flex: 1,
  },
  content: {
    flexGrow: 1,
  },
  header: {
    paddingHorizontal: 18,
    marginBottom: 18,
  },
  backBtn: {
    width: 40,
    height: 40,
    borderRadius: 20,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    marginBottom: 16,
  },
  title: {
    fontSize: 28,
    fontWeight: '700',
  },
  subtitle: {
    marginTop: 6,
    fontSize: 13,
    lineHeight: 18,
  },
  list: {
    gap: 10,
    paddingHorizontal: 16,
  },
});
