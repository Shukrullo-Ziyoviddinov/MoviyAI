import { ShortsPlayer } from '@/components/shorts/ShortsPlayer';
export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return <ShortsPlayer key={id} id={id} />;
}
