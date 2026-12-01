import { MovieCardSkeleton } from '@/components/home/MovieCard';
export function RecommendationSkeleton() {
  return <div className="grid h-full grid-cols-2 content-start gap-3 overflow-hidden p-4 pt-24 sm:grid-cols-3 lg:grid-cols-4">{Array.from({ length: 12 }, (_, i) => <MovieCardSkeleton key={i} grid />)}</div>;
}
