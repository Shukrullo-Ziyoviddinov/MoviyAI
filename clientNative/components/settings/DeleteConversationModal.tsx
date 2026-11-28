import { Modal, Pressable, Text, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { useTheme } from '@/src/stores/useThemeStore';

export function DeleteConversationModal({ title, message, errorMessage, busy, error, onCancel, onConfirm }: { title: string; message?: string; errorMessage?: string; busy: boolean; error: boolean; onCancel: () => void; onConfirm: () => void }) {
  const { colors } = useTheme(), { t } = useTranslation();
  return <Modal transparent animationType="fade" statusBarTranslucent onRequestClose={() => { if (!busy) onCancel(); }}>
    <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', padding: 24 }}>
      <Pressable accessibilityLabel={t('common.close')} disabled={busy} onPress={onCancel} style={{ position: 'absolute', inset: 0, backgroundColor: '#00000099' }} />
      <View accessibilityViewIsModal style={{ width: '100%', maxWidth: 440, padding: 24, borderRadius: 24, borderWidth: 1, borderColor: colors.borderSoft, backgroundColor: colors.panel }}>
        <Text accessibilityRole="header" style={{ color: colors.text, fontSize: 18, fontWeight: '600' }}>{message ?? t('savedConversations.confirm', { title })}</Text>
        {error && <Text accessibilityRole="alert" style={{ color: '#F87171', marginTop: 12 }}>{errorMessage ?? t('savedConversations.error')}</Text>}
        <View style={{ flexDirection: 'row', gap: 12, marginTop: 24 }}>
          <Pressable accessibilityRole="button" disabled={busy} onPress={onConfirm} style={{ flex: 1, borderRadius: 12, paddingVertical: 14, backgroundColor: '#DC2626', opacity: busy ? 0.5 : 1 }}><Text style={{ textAlign: 'center', color: '#fff', fontWeight: '700' }}>{t(busy ? 'common.loading' : 'savedConversations.yes')}</Text></Pressable>
          <Pressable accessibilityRole="button" disabled={busy} onPress={onCancel} style={{ flex: 1, borderRadius: 12, paddingVertical: 14, backgroundColor: '#fff', borderWidth: 1, borderColor: '#E5E7EB' }}><Text style={{ textAlign: 'center', color: '#111827', fontWeight: '700' }}>{t('savedConversations.no')}</Text></Pressable>
        </View>
      </View>
    </View>
  </Modal>;
}
