import { useEffect, useRef, useState } from 'react';
import { FlatList, Pressable, Text, View, useWindowDimensions } from 'react-native';
import Svg, { Path } from 'react-native-svg';
import { router } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useTranslation } from 'react-i18next';
import { ChevronLeftIcon } from '@/components/icons';
import { useTheme } from '@/src/stores/useThemeStore';
import { useChatStore } from '@/src/stores/useChatStore';
import { useAuthStore } from '@/src/stores/useAuthStore';
import { useSideMenuStore } from '@/src/stores/useSideMenuStore';
import { DeleteConversationModal } from './DeleteConversationModal';

export function SavedConversationsPage() {
  const { colors } = useTheme(), { t } = useTranslation(), insets = useSafeAreaInsets(), { width } = useWindowDimensions();
  const chat = useChatStore(state => state), profile = useAuthStore(state => state.profile), requireAuth = useAuthStore(state => state.requireAuth);
  const [selected, setSelected] = useState<string | null>(null), [failed, setFailed] = useState(false);
  const held = useRef(false);
  const rows = profile && chat.owner === profile.id ? chat.conversations : [], target = rows.find(row => row.id === selected);
  const blocked = chat.sending || chat.loading || !!chat.deletingId || !!chat.pinningId;
  useEffect(() => {
    if (!target) return;
    useSideMenuStore.getState().suspendGestures();
    return () => useSideMenuStore.getState().resumeGestures();
  }, [target?.id]);
  function ask(id: string) { setSelected(id); setFailed(false); }
  async function remove() { if (!target || blocked) return; if (await chat.deleteConversation(target.id)) setSelected(null); else setFailed(true); }
  return <View style={{ flex: 1, paddingTop: insets.top + 10, backgroundColor: colors.bg }}>
    <View style={{ paddingHorizontal: 18, paddingBottom: 20 }}>
      <Pressable accessibilityLabel={t('listing.back')} onPress={() => router.back()} style={{ width: 40, height: 40, borderRadius: 20, backgroundColor: colors.panelSoft, alignItems: 'center', justifyContent: 'center', marginBottom: 16 }}><ChevronLeftIcon size={20} color={colors.icon} /></Pressable>
      <Text accessibilityRole="header" style={{ fontSize: 28, fontWeight: '700', color: colors.text }}>{t('settings.savedChats')}</Text>
    </View>
    <FlatList data={chat.listLoading ? [] : rows} keyExtractor={row => row.id} initialNumToRender={16} maxToRenderPerBatch={10} contentContainerStyle={{ paddingHorizontal: 16, paddingBottom: Math.max(insets.bottom, 28) }}
      ListEmptyComponent={!profile ? <Pressable onPress={() => requireAuth('profile')}><Text style={{ color: colors.accent }}>{t('auth.loginRequired')}</Text></Pressable> : <Text style={{ color: colors.textMuted }}>{t(chat.listLoading ? 'common.loading' : 'savedConversations.empty')}</Text>}
      renderItem={({ item }) => <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12, borderWidth: 1, borderColor: colors.borderSoft, borderRadius: 16, backgroundColor: colors.panel, paddingHorizontal: 16, paddingVertical: 8, marginBottom: 8 }}>
        <Pressable disabled={blocked} delayLongPress={500} onPressIn={() => { held.current = false; }} onLongPress={width < 768 ? () => { held.current = true; ask(item.id); } : undefined} onPress={() => { if (held.current) return; void chat.openChat(item.id).then(ok => { if (ok) router.push('/'); }); }} style={{ flex: 1, paddingVertical: 12 }}><Text style={{ color: colors.text, fontSize: 15, fontWeight: '500' }}>{item.title || t('menu.newChat')}</Text></Pressable>
        {width >= 768 && <Pressable accessibilityLabel={t('savedConversations.delete')} disabled={blocked} onPress={() => ask(item.id)} style={{ width: 40, height: 40, backgroundColor: '#DC2626', borderRadius: 12, alignItems: 'center', justifyContent: 'center' }}><Svg width={20} height={20} viewBox="0 0 24 24" fill="none"><Path d="M3 6h18M9 6V4h6v2M5 6l1 14h12l1-14M10 10v6M14 10v6" stroke="#fff" strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round" /></Svg></Pressable>}
      </View>} />
    {target && <DeleteConversationModal key={target.id} title={target.title || t('menu.newChat')} busy={blocked} error={failed} onCancel={() => setSelected(null)} onConfirm={() => void remove()} />}
  </View>;
}
