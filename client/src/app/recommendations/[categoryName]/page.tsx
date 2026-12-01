import { Suspense } from 'react';
import { notFound } from 'next/navigation';
import { isMovieSection } from '@/api/movie-sections';
import { RecomendatPage } from '@/components/recommendations/RecomendatPage';
import { RecommendationSkeleton } from '@/components/recommendations/RecommendationSkeleton';

export default function RecommendationsPage({ params }: { params: Promise<{ categoryName: string }> }) {
  return <Suspense fallback={<RecommendationSkeleton />}>
    <SectionContent params={params} />
  </Suspense>;
}
async function SectionContent({ params }: { params: Promise<{ categoryName: string }> }) {
  const { categoryName } = await params;
  if (!isMovieSection(categoryName)) notFound();
  return <RecomendatPage key={categoryName} category={categoryName} />;
}
