import { Modal, Pressable, Text, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { useTheme } from '@/src/stores/useThemeStore';

export function DataManageConfirmModal({ title, message, busy, error, onCancel, onConfirm }: {
  title: string; message: string; busy: boolean; error?: string; onCancel: () => void; onConfirm: () => void;
}) {
  const { colors } = useTheme(), { t } = useTranslation();
  return <Modal visible transparent animationType="fade" statusBarTranslucent onRequestClose={() => { if (!busy) onCancel(); }}>
    <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', padding: 24 }}>
      <Pressable accessibilityLabel={t('common.close')} disabled={busy} onPress={onCancel} style={{ position: 'absolute', inset: 0, backgroundColor: '#00000099' }} />
      <View accessibilityViewIsModal style={{ width: '100%', maxWidth: 450, borderRadius: 24, borderWidth: 1, padding: 24, backgroundColor: colors.panel, borderColor: colors.borderSoft }}>
        <Text accessibilityRole="header" style={{ fontSize: 20, lineHeight: 28, fontWeight: '800', color: colors.text }}>{title}</Text>
        <Text style={{ marginTop: 10, fontSize: 16, lineHeight: 26, color: colors.textMuted }}>{message}</Text>
        {error && <Text accessibilityRole="alert" style={{ marginTop: 12, fontSize: 14, color: '#F87171' }}>{error}</Text>}
        <View style={{ marginTop: 20, flexDirection: 'row', alignItems: 'center', justifyContent: 'flex-end', gap: 16 }}>
          <Pressable accessibilityRole="button" disabled={busy} onPress={onCancel} style={{ minHeight: 46, paddingHorizontal: 12, justifyContent: 'center', borderRadius: 16, opacity: busy ? 0.5 : 1 }}><Text style={{ color: colors.text, fontSize: 16, fontWeight: '700' }}>{t('common.no')}</Text></Pressable>
          <Pressable accessibilityRole="button" disabled={busy} onPress={onConfirm} style={{ minWidth: 62, minHeight: 46, paddingHorizontal: 20, justifyContent: 'center', alignItems: 'center', borderRadius: 16, backgroundColor: colors.accent, opacity: busy ? 0.5 : 1 }}><Text style={{ color: colors.textOnAccent, fontSize: 16, fontWeight: '700' }}>{t(busy ? 'common.loading' : 'common.yes')}</Text></Pressable>
        </View>
      </View>
    </View>
  </Modal>;
}
