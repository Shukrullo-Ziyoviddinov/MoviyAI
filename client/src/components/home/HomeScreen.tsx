"use client";

import type { Banner } from "@/api/banners";
import type { HomeMovie } from "@/api/movies";
import type { ShortVideo } from '@/api/shorts';
import { FloatingAiButton } from "@/components/home/FloatingAiButton";
import { HomeBanner } from "@/components/home/HomeBanner";
import { HomeHeader } from "@/components/home/HomeHeader";
import { HomeMovies } from "@/components/home/HomeMovies";
import { BottomNav } from "@/components/nav/BottomNav";
import { useTheme } from "@/components/theme/theme-state";
import { useTelegramChrome } from '@/components/telegram/TelegramFullscreen';

export function HomeScreen({ banners, movies, moviesError = false, topSearched = [], weeklySearched = [], shorts = null }: { banners: Banner[] | null; movies: HomeMovie[] | null; moviesError?: boolean; topSearched?: HomeMovie[]; weeklySearched?: HomeMovie[]; shorts?: ShortVideo[] | null }) {
  const { colors } = useTheme();
  const { active: telegram } = useTelegramChrome();

  return (
    <main className="relative h-full" style={{
      backgroundColor: colors.bg,
      // Contain the first child's Telegram header margin. Otherwise it can
      // collapse through main and shift its absolute bottom navigation offscreen.
      display: telegram ? 'flow-root' : undefined,
    }}>
      <div
        className="@container no-scrollbar overflow-y-auto pb-[max(94px,calc(80px+var(--app-bottom-inset,env(safe-area-inset-bottom))))] md:pb-6"
        style={{ marginTop: "var(--tg-chrome)", height: "calc(100% - var(--tg-chrome))" }}
      >
        <HomeBanner banners={banners} />
        <HomeMovies movies={movies} moviesError={moviesError} topSearched={topSearched} weeklySearched={weeklySearched} shorts={shorts} />
      </div>
      <div
        className="pointer-events-none absolute inset-x-0 z-40 max-md:fixed"
        style={{
          top: "var(--tg-chrome, 0px)",
          paddingTop: "var(--tg-home-pad, max(10px, env(safe-area-inset-top)))",
        }}
      >
        <div className="pointer-events-auto flex items-center px-4" style={{ height: "var(--tg-home-row, auto)" }}>
          <HomeHeader />
        </div>
      </div>
      <FloatingAiButton />
      <BottomNav />
    </main>
  );
}
