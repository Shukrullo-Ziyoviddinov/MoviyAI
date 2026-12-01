import { useEffect, useRef, useState } from 'react';
import { Alert, Platform, Pressable, Share, Text, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import Svg, { Path } from 'react-native-svg';
import { BookmarkIcon, SendIcon } from '@/components/icons';
import { fetchShortLike, nativeShortShare, setShortLike, type ShortVideo } from '@/src/api/shorts';
import { useAuthStore } from '@/src/stores/useAuthStore';
import { useWishlistStore } from '@/src/stores/useWishlistStore';
export function ShortActions({ item }: { item: ShortVideo }) {
  const { t } = useTranslation(), token = useAuthStore(s => s.token), requireAuth = useAuthStore(s => s.requireAuth);
  const saved = useWishlistStore(s => s.movieIds.includes(item.movieId)), setSaved = useWishlistStore(s => s.setSaved), loadIds = useWishlistStore(s => s.loadIds);
  const [result, setLike] = useState({ owner: token, liked: false, likeCount: item.likeCount ?? 0 }), [busy, setBusy] = useState(false), [saving, setSaving] = useState(false);
  const like = result.owner === token ? result : { owner: token, liked: false, likeCount: item.likeCount ?? 0 };
  const lock = useRef(false), saveLock = useRef(false), shareLock = useRef(false), alive = useRef(true), version = useRef(0), identity = useRef(token); identity.current = token;
  useEffect(() => {
    alive.current = true; const controller = new AbortController();
    const generation = version.current;
    void fetchShortLike(item.id, controller.signal).then(next => { if (alive.current && !controller.signal.aborted && !lock.current && generation === version.current) setLike({ ...next, owner: token }); }).catch(() => {});
    void loadIds();
    return () => { alive.current = false; controller.abort(); };
  }, [item.id, token, loadIds]);
  async function heart() {
    if (lock.current || !requireAuth()) return; lock.current = true; version.current++; setBusy(true);
    const previous = like, owner = token;
    setLike({ owner, liked: !like.liked, likeCount: Math.max(0, like.likeCount + (like.liked ? -1 : 1)) });
    try { const next = await setShortLike(item.id, !previous.liked); if (alive.current && owner === identity.current) setLike({ ...next, owner }); }
    catch { if (alive.current && owner === identity.current) { setLike(previous); Alert.alert(t('common.error'), t('shorts.likeError')); } }
    finally { lock.current = false; if (alive.current) setBusy(false); }
  }
  async function save() {
    if (saveLock.current || !requireAuth()) return; saveLock.current = true; setSaving(true);
    try { await setSaved(item.movieId, !saved); } catch { if (alive.current) Alert.alert(t('common.error'), t('shorts.saveError')); }
    finally { saveLock.current = false; if (alive.current) setSaving(false); }
  }
  async function share() {
    if (shareLock.current) return;
    shareLock.current = true;
    try { const url = nativeShortShare(item.id); await Share.share(Platform.OS === 'ios' ? { title: item.title, message: item.title, url } : { title: item.title, message: `${item.title}\n${url}` }); }
    catch { Alert.alert(t('common.error'), t('shorts.shareError')); }
    finally { shareLock.current = false; }
  }
  return <View style={{ position: 'absolute', right: 16, top: '46%', alignItems: 'center', gap: 14 }}>
    <View style={{ alignItems: 'center', gap: 1 }}><Pressable accessibilityRole="button" accessibilityLabel={t(like.liked ? 'shorts.unlike' : 'shorts.like')} accessibilityState={{ selected: like.liked, disabled: busy }} disabled={busy} onPress={() => void heart()} hitSlop={8}><Svg width={30} height={30} viewBox="0 0 24 24"><Path d="M12 20.5 4.8 13.7C.7 9.8 6.4 3.5 10.5 7.5L12 9l1.5-1.5c4.1-4 9.8 2.3 5.7 6.2L12 20.5Z" fill={like.liked ? '#F43F5E' : 'none'} stroke={like.liked ? '#F43F5E' : '#fff'} strokeWidth={1.8} strokeLinejoin="round" /></Svg></Pressable><Text style={{ color: '#fff', fontWeight: '600', fontSize: 14 }}>{like.likeCount.toLocaleString()}</Text></View>
    <Pressable accessibilityRole="button" accessibilityLabel={t(saved ? 'shorts.unsaveMovie' : 'movie.save')} accessibilityState={{ selected: saved }} disabled={saving} onPress={() => void save()} hitSlop={8}><BookmarkIcon size={30} color={saved ? '#1e4fd6' : '#fff'} filled={saved} /></Pressable>
    <Pressable accessibilityRole="button" accessibilityLabel={t('shorts.shareLabel')} onPress={() => void share()} hitSlop={8}><View style={{ width: 30, height: 30, alignItems: 'center', justifyContent: 'center' }}><SendIcon size={24} color="#fff" /></View></Pressable>
  </View>;
}
