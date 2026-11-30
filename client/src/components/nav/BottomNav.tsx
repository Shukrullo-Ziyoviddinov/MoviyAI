"use client";

import { Suspense, useEffect, type ReactNode } from "react";
import Image from "next/image";
import { usePathname, useRouter } from "next/navigation";
import { useAuth } from "@/components/auth/auth-state";
import { UserAvatar } from "@/components/common/UserAvatar";
import { HeartIcon, HomeIcon, MenuIcon, PersonIcon, FilmIcon, ChatBubbleIcon } from "@/components/icons";
import { useSideMenu } from "@/components/menu/SideMenu";
import { useTheme } from "@/components/theme/theme-state";
import { useT } from "@/i18n/useT";

export const BOTTOM_NAV_BAR = 60;
export const BOTTOM_NAV_LIFT = 10;

type TabKey = "home" | "favorites" | "kino" | "menu" | "profile" | "shorts" | "chat";
type IconComp = (props: { size?: number; color?: string }) => ReactNode;

function KinoLogo() {
  return (
    <Image
      src="/images/Kino-olami%20logo_preview_rev_1.png"
      alt=""
      width={48}
      height={48}
      className="h-12 w-12 max-w-full object-contain"
    />
  );
}

const TABS: { key: TabKey; labelKey: string; Icon: IconComp; href?: string }[] = [
  { key: "home", labelKey: "menu.home", Icon: HomeIcon, href: "/home" },
  { key: "shorts", labelKey: "shorts.title", Icon: FilmIcon, href: "/shorts" },
  { key: "favorites", labelKey: "menu.favorites", Icon: HeartIcon, href: "/favorites" },
  { key: "kino", labelKey: "", Icon: KinoLogo, href: "/kino-olami" },
  { key: "chat", labelKey: "menu.aiChat", Icon: ChatBubbleIcon, href: "/" },
  { key: "menu", labelKey: "menu.menyu", Icon: MenuIcon },
  { key: "profile", labelKey: "menu.profile", Icon: PersonIcon, href: "/profile" },
];

type KinoNav = { wishlist: boolean; open: (page: "catalog" | "wishlist") => void };

export function BottomNav({ kino }: { kino?: KinoNav } = {}) {
  return (
    <Suspense fallback={null}>
      <BottomNavBar kino={kino} />
    </Suspense>
  );
}

function BottomNavBar({ kino }: { kino?: KinoNav }) {
  const pathname = usePathname();
  const router = useRouter();
  const { colors, isDark } = useTheme();
  const { profile } = useAuth();
  const { mobileOpen, openMenu } = useSideMenu();
  const t = useT();

  useEffect(() => {
    router.prefetch("/home");
    router.prefetch("/favorites");
    router.prefetch("/profile");
  }, [router]);

  if (mobileOpen) return null;

  const active = kino ? (kino.wishlist ? "favorites" : "kino") : TABS.find((tab) => tab.href === pathname)?.key;

  function onTab(key: TabKey, href?: string) {
    if (key === "menu") {
      openMenu();
      return;
    }
    if (kino && (key === "favorites" || key === "kino")) {
      kino.open(key === "favorites" ? "wishlist" : "catalog");
      return;
    }
    if (!href || pathname === href) return;
    if (key === "home" || key === "favorites") router.replace(href);
    else router.push(href);
  }

  return (
    <nav
      data-bottom-nav=""
      className="absolute inset-x-3 z-50 flex h-[60px] items-center justify-center overflow-hidden rounded-[30px] px-2 border md:hidden"
      style={{
        bottom: `calc(${BOTTOM_NAV_LIFT}px + var(--app-bottom-inset, env(safe-area-inset-bottom)))`,
        backgroundColor: colors.panel,
        borderColor: colors.borderSoft,
      }}
    >
      {TABS.map(({ key, labelKey, Icon, href }) => {
        const isActive = key === active;
        const color = isActive ? colors.accentBright : colors.icon;
        return (
          <button
            key={key}
            type="button"
            aria-label={key === "kino" ? "Kino olami" : undefined}
            onClick={() => onTab(key, href)}
            className="flex h-full min-w-0 flex-1 items-center justify-center px-px py-[5px]"
          >
            <span
              className="flex h-full w-full flex-col items-center justify-center gap-px overflow-hidden rounded-[18px] px-0.5"
              style={
                isActive
                  ? { backgroundColor: isDark ? "rgba(30, 79, 214, 0.22)" : "rgba(30, 79, 214, 0.1)" }
                  : undefined
              }
            >
              {key === "profile" && profile?.picture ? (
                <UserAvatar name={profile.name} picture={profile.picture} size={24} />
              ) : (
                <Icon size={24} color={color} />
              )}
              {key !== "kino" && (
                <span
                  className={`max-w-full truncate text-[12px] leading-[14px] ${isActive ? "font-bold" : "font-medium"}`}
                  style={{ color: isActive ? colors.accentBright : colors.textMuted }}
                >
                  {t(labelKey)}
                </span>
              )}
            </span>
          </button>
        );
      })}
    </nav>
  );
}
