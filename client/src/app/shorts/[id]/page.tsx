import { ShortsPlayer } from '@/components/shorts/ShortsPlayer';
export default async function Page({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ from?: string }> }) {
  const { id } = await params;
  const query = await searchParams;
  return <ShortsPlayer key={id} id={id} returnTo={query.from === 'home' ? '/home' : '/shorts'} />;
}
