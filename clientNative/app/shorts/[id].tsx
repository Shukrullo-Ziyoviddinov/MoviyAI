import { useLocalSearchParams } from 'expo-router';
import { ShortsPlayer } from '@/components/shorts/ShortsPlayer';
export default function ShortScreen() {
  const { id, from } = useLocalSearchParams<{ id: string; from?: string }>();
  return <ShortsPlayer key={id} id={id} from={from} />;
}
