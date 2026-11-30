import { GuideSmsBubble } from '@/components/common/GuideSmsBubble';
import { CameraIcon, ChevronLeftIcon, CloseIcon, SendIcon } from '@/components/icons';
import { VideoPreview } from '@/components/chat/VideoPreview';
import { dismissSearchGuide } from '@/src/api/auth';
import { useAuthStore } from '@/src/stores/useAuthStore';
import { useTheme } from '@/src/stores/useThemeStore';
import { getSecureItem, setSecureItem } from '@/src/utils/storage';
import { Image } from 'expo-image';
import * as ImagePicker from 'expo-image-picker';
import { SearchMediaResultModal } from '@/components/search/SearchMediaResultModal';
import { SearchHistory } from '@/components/search/SearchHistory';
import { CatalogSearchResults } from '@/components/search/CatalogSearchResults';
import type { SearchMedia } from '@/src/api/media-search';
import { useSideMenuStore } from '@/src/stores/useSideMenuStore';
import { router } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  Pressable,
  Animated,
  Easing,
  Alert,
  Keyboard,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

const SEARCH_HERO = require('../assets/images/iasearch_preview_rev_1.png');
const SEARCH_GUIDE_KEY = 'moviy-search-guide-understood';

export default function SearchScreen() {
  const { t } = useTranslation();
  const { colors } = useTheme();
  const insets = useSafeAreaInsets();
  const inputRef = useRef<TextInput>(null);
  const [query, setQuery] = useState('');
  const [pendingMedia, setPendingMedia] = useState<SearchMedia | null>(null);
  const textSearching = Boolean(query.trim()) && !pendingMedia;
  const selectionMotion = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    selectionMotion.setValue(0);
    if (pendingMedia) Animated.timing(selectionMotion, { toValue: 1, duration: 220, easing: Easing.out(Easing.cubic), useNativeDriver: true }).start();
    return () => selectionMotion.stopAnimation();
  }, [pendingMedia, selectionMotion]);
  const [searchMedia, setSearchMedia] = useState<SearchMedia | null>(null);
  const [historyId, setHistoryId] = useState<string | null>(null), [hasHistory, setHasHistory] = useState(false), [historyVersion, setHistoryVersion] = useState(0);
  const picking = useRef(false);
  async function pickMedia() {
    if (!requireAuth('profile') || picking.current) return;
    Keyboard.dismiss();
    picking.current = true; useSideMenuStore.getState().suspendGestures();
    try {
      const result = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['images', 'videos'], allowsMultipleSelection: false,
        quality: 0.9, preferredAssetRepresentationMode: ImagePicker.UIImagePickerPreferredAssetRepresentationMode.Compatible });
      if (!result.canceled && result.assets[0]) {
        const asset = result.assets[0];
        const type = asset.type === 'video' ? 'video' : 'image';
        if (asset.fileSize && asset.fileSize > (type === 'video' ? 80 : 4) * 1024 * 1024 || asset.duration && asset.duration > 180000) { Alert.alert(t('common.error'), t('mediaSearch.invalid')); return; }
        setPendingMedia({ uri: asset.uri, type, mimeType: asset.mimeType, fileName: asset.fileName ?? undefined, durationSeconds: asset.duration ? asset.duration / 1000 : undefined });
      }
    } catch { Alert.alert(t('common.error'), t('mediaSearch.invalid')); }
    finally { picking.current = false; useSideMenuStore.getState().resumeGestures(); }
  }
  const [showGuide, setShowGuide] = useState(false);
  const [guideReady, setGuideReady] = useState(false);
  const profile = useAuthStore((s) => s.profile);
  const setSession = useAuthStore((s) => s.setSession);
  const requireAuth = useAuthStore((s) => s.requireAuth);
  useEffect(() => {
    const frame = requestAnimationFrame(() => { setHistoryId(null); setSearchMedia(null); setPendingMedia(null); });
    return () => cancelAnimationFrame(frame);
  }, [profile?.id]);

  useEffect(() => {
    let cancelled = false;
    void (async () => {
      const local = await getSecureItem(SEARCH_GUIDE_KEY);
      if (cancelled) return;
      const understood =
        local === '1' || Boolean(profile?.searchGuideUnderstood);
      setShowGuide(!understood);
      setGuideReady(true);
    })();
    return () => {
      cancelled = true;
    };
  }, [profile?.searchGuideUnderstood]);

  const onGotIt = () => {
    if (!requireAuth('profile')) return;
    setShowGuide(false);
    void (async () => {
      try {
        await setSecureItem(SEARCH_GUIDE_KEY, '1');
        const next = await dismissSearchGuide();
        const activeToken = useAuthStore.getState().token;
        if (activeToken) await setSession(activeToken, next);
      } catch {
        // already hidden; local flag is saved when the write succeeds
      }
    })();
  };

  return (
    <View style={[styles.root, { backgroundColor: colors.bg }]}>
      <View
        style={[
          styles.topBar,
          {
            paddingTop: insets.top + 10,
            borderBottomColor: colors.borderSoft,
          },
        ]}
      >
        <Pressable
          style={[
            styles.backBtn,
            { backgroundColor: colors.panelSoft, borderColor: colors.borderSoft },
          ]}
          onPress={() => router.back()}
          hitSlop={8}
        >
          <ChevronLeftIcon size={22} color={colors.icon} />
        </Pressable>

        <View
          style={[
            styles.inputWrap,
            {
              backgroundColor: colors.panelSoft,
              borderColor: colors.borderSoft,
            },
          ]}
        >
          {pendingMedia ? <Animated.View style={{ flex: 1, minWidth: 0, flexDirection: 'row', alignItems: 'center', gap: 8, paddingVertical: 6, paddingRight: 8, opacity: selectionMotion, transform: [{ translateY: selectionMotion.interpolate({ inputRange: [0, 1], outputRange: [5, 0] }) }] }}>
            {pendingMedia.type === 'image' ? <Image source={{ uri: pendingMedia.uri }} contentFit="cover" style={{ width: 32, height: 32, borderRadius: 8 }} /> : <View style={{ width: 32, height: 32, borderRadius: 8, overflow: 'hidden', backgroundColor: colors.bg }}><VideoPreview key={pendingMedia.uri} uri={pendingMedia.uri} /></View>}
            <Text numberOfLines={1} style={{ flex: 1, fontSize: 14, fontWeight: '500', color: colors.text }}>{pendingMedia.fileName || t('mediaSearch.selected')}</Text>
          </Animated.View> : <TextInput
            ref={inputRef}
            value={query}
            maxLength={120}
            onChangeText={setQuery}
            placeholder={t('search.placeholder')}
            placeholderTextColor={colors.textMuted}
            style={[styles.input, { color: colors.text }]}
            returnKeyType="search"
            autoCorrect={false}
            autoCapitalize="none"
            clearButtonMode="while-editing"
          />}
          {pendingMedia ? <Pressable accessibilityLabel={t('chat.send')} hitSlop={6} onPress={() => { Keyboard.dismiss(); setSearchMedia(pendingMedia); setPendingMedia(null); setQuery(''); setShowGuide(false); }} style={{ width: 32, height: 32, borderRadius: 16, backgroundColor: colors.accent, alignItems: 'center', justifyContent: 'center' }}><SendIcon size={17} color={colors.textOnAccent} /></Pressable> : <Pressable
            style={styles.cameraBtn}
            onPress={() => void pickMedia()}
            hitSlop={8}
          >
            <CameraIcon size={28} color={colors.icon} strokeWidth={2.15} />
          </Pressable>}
        </View>
        {pendingMedia && <Pressable accessibilityLabel={t('common.close')} onPress={() => setPendingMedia(null)} hitSlop={6} style={{ width: 46, height: 46, borderRadius: 23, backgroundColor: colors.panelSoft, borderWidth: 1, borderColor: colors.borderSoft, alignItems: 'center', justifyContent: 'center' }}><CloseIcon size={19} color={colors.textMuted} /></Pressable>}
      </View>

      {profile && (searchMedia || historyId) && <SearchMediaResultModal key={profile.id + (historyId || searchMedia!.uri)} media={searchMedia ?? undefined} historyId={historyId ?? undefined} onClose={() => { setSearchMedia(null); setHistoryId(null); setHistoryVersion(value => value + 1); }} />}
      {textSearching && <CatalogSearchResults query={query} />}
      <View style={{ flex: 1, display: textSearching ? 'none' : 'flex' }}>
      <SearchHistory version={historyVersion} onOpen={id => { setHistoryId(id); setShowGuide(false); }} onHasItems={setHasHistory} />

      {!hasHistory && <View style={styles.hero}>
        <Image
          source={SEARCH_HERO}
          style={styles.heroImage}
          contentFit="contain"
        />

        <Text style={[styles.eyebrow, { color: colors.accent }]}>
          {t('search.aiHelper')}
        </Text>
        <Text style={[styles.headline, { color: colors.text }]}>
          {t('search.heroTitle')}
        </Text>
        <Text style={[styles.subtitle, { color: colors.textMuted }]}>
          {t('search.heroSubtitle')}
        </Text>
      </View>}

      </View>
      {guideReady ? (
        <GuideSmsBubble
          visible={showGuide && !textSearching && !pendingMedia}
          text={t('search.guideText')}
          gotItLabel={t('search.guideGotIt')}
          onGotIt={onGotIt}
          tail="up"
          accent={colors.accent}
          textOnAccent={colors.textOnAccent}
          style={[styles.guideWrap, { top: insets.top + 64 }]}
        />
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
  },
  topBar: {
    zIndex: 10,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingHorizontal: 14,
    paddingBottom: 12,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  backBtn: {
    width: 42,
    height: 42,
    borderRadius: 21,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
  },
  inputWrap: {
    flex: 1,
    minHeight: 42,
    borderRadius: 21,
    borderWidth: 1,
    flexDirection: 'row',
    alignItems: 'center',
    paddingLeft: 14,
    paddingRight: 6,
  },
  input: {
    flex: 1,
    fontSize: 16,
    fontWeight: '500',
    paddingVertical: 10,
    paddingRight: 8,
  },
  cameraBtn: {
    width: 40,
    height: 40,
    borderRadius: 20,
    alignItems: 'center',
    justifyContent: 'center',
  },
  guideWrap: {
    position: 'absolute',
    left: 0,
    right: 0,
    paddingHorizontal: 14,
    paddingLeft: 66,
  },
  hero: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 32,
    paddingBottom: 48,
  },
  heroImage: {
    width: 150,
    height: 150,
    marginBottom: 22,
  },
  eyebrow: {
    fontSize: 13,
    fontWeight: '700',
    letterSpacing: 0.3,
    textTransform: 'uppercase',
    marginBottom: 10,
    textAlign: 'center',
  },
  headline: {
    fontSize: 22,
    fontWeight: '700',
    textAlign: 'center',
    lineHeight: 30,
    marginBottom: 10,
  },
  subtitle: {
    fontSize: 15,
    fontWeight: '500',
    textAlign: 'center',
    lineHeight: 22,
    maxWidth: 300,
  },
});
