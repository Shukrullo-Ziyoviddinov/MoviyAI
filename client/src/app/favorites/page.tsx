"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { fetchWishlistMovies, toggleWishlistMovie, type WishlistMovie } from "@/api/wishlist";
import { useAuth } from "@/components/auth/auth-state";
import { ChatBubbleIcon, HeartIcon } from "@/components/icons";
import { FloatingAiButton } from "@/components/home/FloatingAiButton";
import { HomeHeader } from "@/components/home/HomeHeader";
import { useSideMenu } from "@/components/menu/SideMenu";
import { BottomNav } from "@/components/nav/BottomNav";
import { useTheme } from "@/components/theme/theme-state";
import { useT } from "@/i18n/useT";
import { WishlistCard, WishlistCardSkeleton } from "@/components/wishlist/WishlistCard";
import { useWishlistRevision } from '@/hooks/useWishlistRevision';

export default function FavoritesPage() {
  const router = useRouter();
  const { colors, isDark } = useTheme();
  const { token } = useAuth();
  const wishlistRevision = useWishlistRevision();
  const { desktopOpen } = useSideMenu();
  const t = useT();
  const [movies, setMovies] = useState<WishlistMovie[] | null>(null);

  useEffect(() => {
    let alive = true;
    fetchWishlistMovies()
      .then((next) => {
        if (alive) setMovies(next);
      })
      .catch(() => {
        if (alive) setMovies([]);
      });
    return () => {
      alive = false;
    };
  }, [token, wishlistRevision]);

  const columns = desktopOpen ? "md:grid-cols-5" : "md:grid-cols-7";
  const gridClass = `grid content-start grid-cols-2 gap-x-3 gap-y-3.5 md:gap-x-2.5 md:gap-y-3 ${columns}`;
  const listClass =
    "no-scrollbar h-full min-h-0 overflow-y-auto overscroll-contain px-4 pb-[max(94px,calc(80px+var(--app-bottom-inset,env(safe-area-inset-bottom))))] md:pb-6";
  const listPad = {
    paddingTop: "calc(var(--tg-chrome, 0px) + max(64px, calc(env(safe-area-inset-top) + 64px), calc(var(--tg-home-row, 0px) + 16px)))",
  };

  async function onToggleSave(movieId: number) {
    const previous = movies;
    setMovies((list) => list?.filter((item) => item.id !== movieId) ?? list);
    try {
      const result = await toggleWishlistMovie(movieId);
      if (result.saved) setMovies(previous);
    } catch {
      setMovies(previous);
    }
  }

  return (
    <main className="relative h-full min-h-0 overflow-hidden" style={{ backgroundColor: colors.bg }}>
      {movies === null ? (
        <div className={listClass} style={listPad}>
          <div className={gridClass}>
            {Array.from({ length: 6 }, (_, index) => (
              <WishlistCardSkeleton key={index} />
            ))}
          </div>
        </div>
      ) : movies.length > 0 ? (
        <div className={listClass} style={listPad}>
          <div className={gridClass}>
            {movies.map((movie) => (
              <WishlistCard key={movie.id} movie={movie} onToggleSave={(id) => void onToggleSave(id)} />
            ))}
          </div>
        </div>
      ) : (
      <div className="flex h-full flex-col items-center justify-center px-4">
        <div
          className="mb-5 flex h-24 w-24 items-center justify-center rounded-[28px] border"
          style={{
            backgroundColor: isDark ? "rgba(244, 114, 182, 0.14)" : "rgba(244, 114, 182, 0.1)",
            borderColor: colors.borderSoft,
          }}
        >
          <HeartIcon size={44} color="#F472B6" />
        </div>
        <p className="text-center text-[20px] font-bold" style={{ color: colors.text }}>
          {t("favorites.emptyTitle")}
        </p>
        <p className="mt-2 max-w-[300px] text-center text-[14px] leading-5" style={{ color: colors.textMuted }}>
          {t("favorites.emptySubtitle")}
        </p>
        <button
          type="button"
          onClick={() => router.push("/")}
          className="mt-[22px] flex items-center gap-2 rounded-[14px] px-5 py-[13px]"
          style={{ backgroundColor: colors.accent }}
        >
          <ChatBubbleIcon size={18} color={colors.textOnAccent} />
          <span className="text-[15px] font-bold" style={{ color: colors.textOnAccent }}>
            {t("favorites.goToChat")}
          </span>
        </button>
      </div>
      )}
      <div
        className="pointer-events-none absolute inset-x-0 z-20 max-md:fixed"
        style={{
          top: "var(--tg-chrome, 0px)",
          paddingTop: "var(--tg-home-pad, max(10px, env(safe-area-inset-top)))",
        }}
      >
        <div className="pointer-events-auto flex items-center px-4" style={{ height: "var(--tg-home-row, 44px)" }}>
          <HomeHeader />
        </div>
      </div>
      <FloatingAiButton />
      <BottomNav />
    </main>
  );
}
