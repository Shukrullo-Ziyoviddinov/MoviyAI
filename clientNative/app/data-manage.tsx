import { ConfirmModal } from '@/components/common/ConfirmModal';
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
import { DeleteConversationModal } from '@/components/settings/DeleteConversationModal';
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
  danger: boolean;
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
    danger: true,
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
    danger: true,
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
    danger: true,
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
    danger: true,
  },
];

export default function DataManageScreen() {
  const { t } = useTranslation();
  const { colors } = useTheme();
  const insets = useSafeAreaInsets();
  const [active, setActive] = useState<ActionKey | null>(null);
  const [failed, setFailed] = useState(false);
  const [askOwner, setAskOwner] = useState<string | null>(null);
  const [clearingSearch, setClearingSearch] = useState(false);
  const searchLock = useRef(false);
  const chat = useChatStore(state => state), profile = useAuthStore(state => state.profile), requireAuth = useAuthStore(state => state.requireAuth);
  const busy = clearingSearch || chat.sending || chat.loading || !!chat.deletingId || !!chat.pinningId;
  async function clearChats() {
    if (busy || !profile || askOwner !== profile.id) return;
    setFailed(false);
    if (await chat.deleteAllConversations()) setActive(null); else setFailed(true);
  }
  async function clearSearches() {
    if (busy || searchLock.current || !profile || askOwner !== profile.id) return;
    searchLock.current = true; setClearingSearch(true); setFailed(false);
    try { await clearSearchHistory(); setActive(null); }
    catch { setFailed(true); }
    finally { searchLock.current = false; setClearingSearch(false); }
  }
  async function clearMedia() {
    if (busy || !profile || askOwner !== profile.id) return;
    setFailed(false);
    if (await chat.deleteUserUploads()) setActive(null); else setFailed(true);
  }

  const current = ACTIONS.find((a) => a.key === active) ?? null;

  const handleConfirm = () => {
    // Keyin real delete/view logikasi ulanadi
    setActive(null);
  };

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
              onPress={() => { if (busy) return; if ((action.key === 'chats' || action.key === 'searches' || action.key === 'media') && !requireAuth('profile')) return; setAskOwner(profile?.id ?? null); setFailed(false); setActive(action.key); }}
            />
          ))}
        </View>
      </ScrollView>

      {current?.key === 'chats' && profile && askOwner === profile.id && <DeleteConversationModal title={t(current.modalTitleKey)} message={t(current.modalBodyKey)} busy={busy} error={failed} onCancel={() => setActive(null)} onConfirm={() => void clearChats()} />}
      {current?.key === 'searches' && profile && askOwner === profile.id && <DeleteConversationModal title={t(current.modalTitleKey)} message={t(current.modalBodyKey)} errorMessage={t('mediaSearch.historyError')} busy={busy} error={failed} onCancel={() => setActive(null)} onConfirm={() => void clearSearches()} />}
      {current?.key === 'media' && profile && askOwner === profile.id && <DeleteConversationModal title={t(current.modalTitleKey)} message={t('dataManage.userMediaModalBody')} errorMessage={t('dataManage.mediaError')} busy={busy} error={failed} onCancel={() => setActive(null)} onConfirm={() => void clearMedia()} />}
      <ConfirmModal
        visible={!!current && current.key !== 'chats' && current.key !== 'searches' && current.key !== 'media'}
        title={current ? t(current.modalTitleKey) : ''}
        message={current ? t(current.modalBodyKey) : ''}
        confirmLabel={t('common.yes')}
        cancelLabel={t('common.no')}
        danger={current?.danger ?? true}
        onConfirm={handleConfirm}
        onCancel={() => setActive(null)}
      />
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
