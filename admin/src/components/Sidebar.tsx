"use client";

import { Orbitron } from "next/font/google";
import Image from "next/image";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useRef, useState } from "react";
import { useAdminAuth } from "@/components/auth/AdminAuthProvider";
import { BotSubscriptionModal } from "@/components/bot/BotSubscriptionModal";
import { BotAdvertisementModal } from "@/components/bot/BotAdvertisementModal";
import { CountryManager } from "@/components/countries/CountryManager";
import { GenreManager } from "@/components/genres/GenreManager";
import { MiniModal } from "@/components/MiniModal";
import { isNavActive, navItems } from "@/components/nav";

const brandFont = Orbitron({
  subsets: ["latin"],
  weight: "700",
});

const COLLAPSED = 72;
const MIN = 200;
const MAX = 400;
const DEFAULT = 240;
const CLOSE_UNDER = 160;

function HomeIcon() {
  return (
    <svg width="20" height="20" viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <path
        d="M4 10.5 12 4l8 6.5V20a1 1 0 0 1-1 1h-5v-6H10v6H5a1 1 0 0 1-1-1z"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinejoin="round"
      />
    </svg>
  );
}

function MovieIcon() {
  return (
    <svg width="20" height="20" viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <rect x="3" y="5" width="18" height="14" rx="2" stroke="currentColor" strokeWidth="2" />
      <path
        d="M8 5v14M16 5v14M3 9h5M3 15h5M16 9h5M16 15h5"
        stroke="currentColor"
        strokeWidth="2"
      />
    </svg>
  );
}

function ShortsIcon() {
  return <svg width="20" height="20" viewBox="0 0 24 24" fill="none" aria-hidden="true"><rect x="5" y="2" width="14" height="20" rx="3" stroke="currentColor" strokeWidth="2" /><path d="m10 8 5 4-5 4V8Z" stroke="currentColor" strokeWidth="1.7" strokeLinejoin="round" /></svg>;
}

function CountryIcon() {
  return (
    <svg width="20" height="20" viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <circle cx="12" cy="12" r="8" stroke="currentColor" strokeWidth="2" />
      <path
        d="M4 12h16M12 4c2.2 2.4 3.3 5.1 3.3 8S14.2 17.6 12 20c-2.2-2.4-3.3-5.1-3.3-8S9.8 6.4 12 4z"
        stroke="currentColor"
        strokeWidth="2"
      />
    </svg>
  );
}

function GenreIcon() {
  return (
    <svg width="20" height="20" viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <path
        d="M4 7h16M4 12h16M4 17h10"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
      />
    </svg>
  );
}

function ActorIcon() {
  return (
    <svg width="20" height="20" viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <circle cx="12" cy="8" r="3.5" stroke="currentColor" strokeWidth="2" />
      <path
        d="M5 19.5C5.8 16.5 8.2 14.5 12 14.5C15.8 14.5 18.2 16.5 19 19.5"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
      />
    </svg>
  );
}

function BannerIcon() {
  return (
    <svg width="20" height="20" viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <rect x="3" y="6" width="18" height="12" rx="2" stroke="currentColor" strokeWidth="2" />
      <path d="M3 15l5-4 4 3 3-2 6 5" stroke="currentColor" strokeWidth="2" strokeLinejoin="round" />
    </svg>
  );
}

const icons = {
  "/": HomeIcon,
  "/movies": MovieIcon,
  "/shorts": ShortsIcon,
  "/actors": ActorIcon,
  "/banners": BannerIcon,
} as const;

function LogoutIcon() {
  return (
    <svg width="20" height="20" viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <path
        d="M10 7V5a2 2 0 0 1 2-2h7a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2h-7a2 2 0 0 1-2-2v-2"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinejoin="round"
      />
      <path d="M15 12H3M6 9l-3 3 3 3" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

export function Sidebar() {
  const pathname = usePathname();
  const { logout } = useAdminAuth();
  const [logoutOpen, setLogoutOpen] = useState(false);
  const [width, setWidth] = useState(DEFAULT);
  const [genresOpen, setGenresOpen] = useState(false);
  const [countriesOpen, setCountriesOpen] = useState(false);
  const [subscriptionsOpen, setSubscriptionsOpen] = useState(false);
  const [advertisementOpen, setAdvertisementOpen] = useState(false);
  const dragRef = useRef<{ x: number; width: number } | null>(null);
  const iconOnly = width < MIN;

  function onPointerDown(event: React.PointerEvent<HTMLDivElement>) {
    event.currentTarget.setPointerCapture(event.pointerId);
    dragRef.current = { x: event.clientX, width };
    document.body.style.cursor = "col-resize";
    document.body.style.userSelect = "none";
  }

  function onPointerMove(event: React.PointerEvent<HTMLDivElement>) {
    const drag = dragRef.current;
    if (!drag) return;
    const next = drag.width + event.clientX - drag.x;
    setWidth(Math.min(MAX, Math.max(COLLAPSED, next)));
  }

  function onPointerUp() {
    if (!dragRef.current) return;
    dragRef.current = null;
    document.body.style.cursor = "";
    document.body.style.userSelect = "";
    setWidth((current) => {
      if (current < CLOSE_UNDER) return COLLAPSED;
      if (current < MIN) return MIN;
      return current;
    });
  }

  return (
    <aside
      className={`relative flex h-full shrink-0 flex-col border-r border-[rgba(40,70,130,0.35)] bg-[#070A12] ${
        iconOnly ? "overflow-visible" : "overflow-hidden"
      }`}
      style={{ width }}
    >
      <div
        className={
          iconOnly
            ? "flex h-16 items-center justify-center"
            : "flex h-16 items-center gap-3 px-5"
        }
      >
        <span className="flex h-8 w-8 shrink-0 items-center justify-center overflow-hidden rounded-lg bg-[#1E4FD6] p-0.5">
          <Image
            src="/img/MY_preview_rev_1.png"
            alt=""
            width={28}
            height={28}
            className="h-full w-full object-contain mix-blend-screen"
            priority
          />
        </span>
        {iconOnly ? null : (
          <span
            className={`${brandFont.className} whitespace-nowrap text-[22px] leading-none font-bold tracking-wide text-[#F3F4F6]`}
          >
            MoviyAI
          </span>
        )}
      </div>
      <nav
        className={
          iconOnly
            ? "flex flex-1 flex-col items-center gap-1 px-2 py-2"
            : "flex flex-1 flex-col gap-1 px-3 py-2"
        }
      >
        {navItems.map((item) => {
          const active = isNavActive(pathname, item.href);
          const Icon = icons[item.href];
          return (
            <Link
              key={item.href}
              href={item.href}
              className={
                iconOnly
                  ? `group relative flex h-10 w-10 items-center justify-center rounded-lg text-[#F3F4F6] ${
                      active
                        ? "border border-[rgba(40,70,130,0.35)] bg-[#101624]"
                        : ""
                    }`
                  : `flex items-center gap-3 whitespace-nowrap rounded-lg px-3 py-2.5 text-sm font-medium text-[#F3F4F6] ${
                      active
                        ? "border border-[rgba(40,70,130,0.35)] bg-[#101624]"
                        : ""
                    }`
              }
            >
              <Icon />
              {iconOnly ? (
                <span className="pointer-events-none absolute left-full top-1/2 z-20 ml-3 hidden -translate-y-1/2 whitespace-nowrap rounded-lg border border-[rgba(40,70,130,0.35)] bg-[#101624] px-2.5 py-1.5 text-sm font-medium text-[#F3F4F6] group-hover:block group-focus-visible:block">
                  <span
                    aria-hidden="true"
                    className="absolute top-1/2 right-full -translate-y-1/2 border-y-[7px] border-r-[7px] border-y-transparent border-r-[rgba(40,70,130,0.35)]"
                  />
                  <span
                    aria-hidden="true"
                    className="absolute top-1/2 right-[calc(100%-1px)] -translate-y-1/2 border-y-[6px] border-r-[6px] border-y-transparent border-r-[#101624]"
                  />
                  {item.label}
                </span>
              ) : (
                item.label
              )}
            </Link>
          );
        })}
        <button
          type="button"
          onClick={() => setGenresOpen(true)}
          className={
            iconOnly
              ? `group relative flex h-10 w-10 items-center justify-center rounded-lg text-[#F3F4F6] ${
                  genresOpen ? "border border-[rgba(40,70,130,0.35)] bg-[#101624]" : ""
                }`
              : `flex items-center gap-3 whitespace-nowrap rounded-lg px-3 py-2.5 text-left text-sm font-medium text-[#F3F4F6] ${
                  genresOpen ? "border border-[rgba(40,70,130,0.35)] bg-[#101624]" : ""
                }`
          }
        >
          <GenreIcon />
          {iconOnly ? (
            <span className="pointer-events-none absolute left-full top-1/2 z-20 ml-3 hidden -translate-y-1/2 whitespace-nowrap rounded-lg border border-[rgba(40,70,130,0.35)] bg-[#101624] px-2.5 py-1.5 text-sm font-medium text-[#F3F4F6] group-hover:block group-focus-visible:block">
              <span
                aria-hidden="true"
                className="absolute top-1/2 right-full -translate-y-1/2 border-y-[7px] border-r-[7px] border-y-transparent border-r-[rgba(40,70,130,0.35)]"
              />
              <span
                aria-hidden="true"
                className="absolute top-1/2 right-[calc(100%-1px)] -translate-y-1/2 border-y-[6px] border-r-[6px] border-y-transparent border-r-[#101624]"
              />
              Janer malumotlari
            </span>
          ) : (
            "Janer malumotlari"
          )}
        </button>
        <button
          type="button"
          onClick={() => setCountriesOpen(true)}
          className={
            iconOnly
              ? `group relative flex h-10 w-10 items-center justify-center rounded-lg text-[#F3F4F6] ${
                  countriesOpen ? "border border-[rgba(40,70,130,0.35)] bg-[#101624]" : ""
                }`
              : `flex items-center gap-3 whitespace-nowrap rounded-lg px-3 py-2.5 text-left text-sm font-medium text-[#F3F4F6] ${
                  countriesOpen ? "border border-[rgba(40,70,130,0.35)] bg-[#101624]" : ""
                }`
          }
        >
          <CountryIcon />
          {iconOnly ? (
            <span className="pointer-events-none absolute left-full top-1/2 z-20 ml-3 hidden -translate-y-1/2 whitespace-nowrap rounded-lg border border-[rgba(40,70,130,0.35)] bg-[#101624] px-2.5 py-1.5 text-sm font-medium text-[#F3F4F6] group-hover:block group-focus-visible:block">
              <span
                aria-hidden="true"
                className="absolute top-1/2 right-full -translate-y-1/2 border-y-[7px] border-r-[7px] border-y-transparent border-r-[rgba(40,70,130,0.35)]"
              />
              <span
                aria-hidden="true"
                className="absolute top-1/2 right-[calc(100%-1px)] -translate-y-1/2 border-y-[6px] border-r-[6px] border-y-transparent border-r-[#101624]"
              />
              Davlat malumotlari
            </span>
          ) : (
            "Davlat malumotlari"
          )}
        </button>
        <button
          type="button"
          aria-label="Bot obuna kanali"
          title={iconOnly ? "Bot obuna kanali" : undefined}
          onClick={() => setSubscriptionsOpen(true)}
          className={`flex h-10 items-center rounded-lg text-sm font-medium text-[#F3F4F6] hover:bg-[#101624] ${iconOnly ? "w-10 justify-center" : "gap-3 px-3"} ${subscriptionsOpen ? "bg-[#101624]" : ""}`}
        >
          <svg width="20" height="20" viewBox="0 0 24 24" fill="none" aria-hidden="true">
            <path d="m3 5 18 7-18 7 3-7-3-7Zm3 7h15" stroke="currentColor" strokeWidth="2" strokeLinejoin="round" />
          </svg>
          {iconOnly ? null : "Bot obuna kanali"}
        </button>
        <button
          type="button"
          aria-label="Botga reklama yuborish"
          title={iconOnly ? "Botga reklama yuborish" : undefined}
          onClick={() => setAdvertisementOpen(true)}
          className={`flex h-10 items-center rounded-lg text-sm font-medium text-[#F3F4F6] hover:bg-[#101624] ${iconOnly ? "w-10 justify-center" : "gap-3 px-3"} ${advertisementOpen ? "bg-[#101624]" : ""}`}
        >
          <svg width="20" height="20" viewBox="0 0 24 24" fill="none" aria-hidden="true">
            <path d="M3 11v3a2 2 0 0 0 2 2h4l11 4V5L9 9H5a2 2 0 0 0-2 2Zm6 5 2 5H7l-2-5m4-7v7" stroke="currentColor" strokeWidth="2" strokeLinejoin="round" />
          </svg>
          {iconOnly ? null : "Botga reklama yuborish"}
        </button>
      </nav>
      <div className={iconOnly ? "flex justify-center px-2 pb-4" : "px-3 pb-4"}>
        <button
          type="button"
          onClick={() => setLogoutOpen(true)}
          className={
            iconOnly
              ? "group relative flex h-10 w-10 items-center justify-center rounded-lg text-[#F3F4F6]"
              : "flex w-full items-center gap-3 whitespace-nowrap rounded-lg px-3 py-2.5 text-left text-sm font-medium text-[#F3F4F6]"
          }
        >
          <LogoutIcon />
          {iconOnly ? (
            <span className="pointer-events-none absolute left-full top-1/2 z-20 ml-3 hidden -translate-y-1/2 whitespace-nowrap rounded-lg border border-[rgba(40,70,130,0.35)] bg-[#101624] px-2.5 py-1.5 text-sm font-medium text-[#F3F4F6] group-hover:block group-focus-visible:block">
              Hisobdan chiqish
            </span>
          ) : (
            "Hisobdan chiqish"
          )}
        </button>
      </div>
      <MiniModal
        open={logoutOpen}
        message="Chindan ham hisobdan chiqmoqchimisiz?"
        onClose={() => setLogoutOpen(false)}
        onConfirm={() => {
          setLogoutOpen(false);
          logout();
        }}
      />
      <GenreManager open={genresOpen} onClose={() => setGenresOpen(false)} />
      <CountryManager open={countriesOpen} onClose={() => setCountriesOpen(false)} />
      {subscriptionsOpen && <BotSubscriptionModal onClose={() => setSubscriptionsOpen(false)} />}
      {advertisementOpen && <BotAdvertisementModal onClose={() => setAdvertisementOpen(false)} />}
      <div
        role="separator"
        aria-orientation="vertical"
        aria-label="Sidebar kengligi"
        aria-valuenow={width}
        aria-valuemin={COLLAPSED}
        aria-valuemax={MAX}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
        onPointerCancel={onPointerUp}
        className="absolute inset-y-0 right-0 z-10 w-2 cursor-col-resize touch-none"
      />
    </aside>
  );
}
