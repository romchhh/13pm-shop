"use client";

import Image from "next/image";
import Link from "next/link";
import BrandLogo from "./BrandLogo";
import { useEffect, useRef, useState } from "react";
import { usePathname, useRouter } from "next/navigation";
import { useSession } from "next-auth/react";
import { useAppContext } from "@/lib/GeneralProvider";
import { useBasket } from "@/lib/BasketProvider";
import { useFavorites } from "@/lib/FavoritesProvider";
import { useCategories } from "@/lib/CategoriesProvider";
import SidebarSearch from "./SidebarSearch";
import SidebarMenu from "./SidebarMenu";
import LoginModal from "@/components/auth/LoginModal";
import { siteContact } from "@/lib/siteContact";
import { LABEL_FREE_DELIVERY_FROM_2000 } from "@/lib/siteBrand";

interface Subcategory {
  id: number;
  name: string;
}

const NAV_MENU_LEAVE_DELAY_MS = 200;
const ICON_CART = "/images/icons/cart.svg";
const ICON_LIKE = "/images/icons/like.svg";
const ICON_SEARCH = "/images/icons/search.svg";

function HeaderMenuToggle({
  isOpen,
  onClick,
  className = "",
}: {
  isOpen: boolean;
  onClick: () => void;
  className?: string;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={`flex h-11 w-11 shrink-0 items-center justify-center transition-colors ${className}`}
      aria-label={isOpen ? "Закрити меню" : "Відкрити меню"}
      aria-expanded={isOpen}
    >
      {isOpen ? (
        <svg className="h-8 w-8" fill="none" stroke="currentColor" viewBox="0 0 24 24" strokeWidth={2.75}>
          <path strokeLinecap="round" d="M6 18L18 6M6 6l12 12" />
        </svg>
      ) : (
        <svg className="h-8 w-8" fill="none" stroke="currentColor" viewBox="0 0 24 24" strokeWidth={2.75}>
          <path strokeLinecap="round" d="M3.75 6.75h16.5M3.75 12h16.5m-16.5 5.25h16.5" />
        </svg>
      )}
    </button>
  );
}

function PhoneLink({
  phone,
  className = "",
  iconSize = 16,
}: {
  phone: (typeof siteContact.phones)[number];
  className?: string;
  iconSize?: number;
}) {
  return (
    <a
      href={`tel:${phone.tel}`}
      className={`inline-flex shrink-0 items-center gap-1.5 font-['Montserrat'] font-medium hover:opacity-80 transition-opacity whitespace-nowrap ${className}`}
    >
      <svg
        width={iconSize}
        height={iconSize}
        viewBox="0 0 24 24"
        fill="currentColor"
        aria-hidden
        className="shrink-0"
      >
        <path d="M6.62 10.79c1.44 2.83 3.76 5.14 6.59 6.59l2.2-2.2c.27-.27.67-.36 1.02-.24 1.12.37 2.33.57 3.57.57.55 0 1 .45 1 1V20c0 .55-.45 1-1 1-9.39 0-17-7.61-17-17 0-.55.45-1 1-1h3.5c.55 0 1 .45 1 1 0 1.25.2 2.45.57 3.57.11.35.03.74-.25 1.02l-2.2 2.2z" />
      </svg>
      <span>{phone.display}</span>
    </a>
  );
}

function TopContactBar({ className = "" }: { className?: string }) {
  const primaryPhone = siteContact.phones[0];

  return (
    <div className={`bg-[var(--site-bar-dark)] text-white shrink-0 ${className}`}>
      <div className="max-w-[1920px] mx-auto px-3 sm:px-6 lg:px-12 min-h-10 lg:min-h-11 py-1.5 flex flex-nowrap items-center justify-between gap-2 lg:gap-6">
        <p className="min-w-0 font-['Montserrat'] text-[10px] leading-tight sm:text-xs font-medium lg:text-sm truncate">
          {LABEL_FREE_DELIVERY_FROM_2000}
        </p>

        <PhoneLink
          phone={primaryPhone}
          className="text-[10px] sm:text-xs lg:hidden"
          iconSize={14}
        />

        <div className="hidden lg:flex items-center gap-8 shrink-0">
          {siteContact.phones.map((phone) => (
            <PhoneLink key={phone.tel} phone={phone} className="text-sm" />
          ))}
          <a
            href={siteContact.facebookUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-2 font-['Montserrat'] text-sm font-medium hover:opacity-80 transition-opacity"
          >
            <svg width="18" height="18" viewBox="0 0 24 24" fill="currentColor" aria-hidden className="shrink-0">
              <path d="M24 12.073c0-6.627-5.373-12-12-12s-12 5.373-12 12c0 5.99 4.388 10.954 10.125 11.854v-8.385H7.078v-3.47h3.047V9.43c0-3.007 1.792-4.669 4.533-4.669 1.312 0 2.686.235 2.686.235v2.953H15.83c-1.491 0-1.956.925-1.956 1.874v2.25h3.328l-.532 3.47h-2.796v8.385C19.612 23.027 24 18.062 24 12.073z" />
            </svg>
            <span>Facebook</span>
          </a>
          <a
            href={siteContact.instagramUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-2 font-['Montserrat'] text-sm font-medium hover:opacity-80 transition-opacity"
          >
            <svg width="18" height="18" viewBox="0 0 24 24" fill="currentColor" aria-hidden className="shrink-0">
              <path d="M12 2.163c3.204 0 3.584.012 4.85.07 3.252.148 4.771 1.691 4.919 4.919.058 1.265.069 1.645.069 4.849 0 3.205-.012 3.584-.069 4.849-.149 3.225-1.664 4.771-4.919 4.919-1.266.058-1.644.07-4.85.07-3.204 0-3.584-.012-4.849-.07-3.26-.149-4.771-1.699-4.919-4.92-.058-1.265-.07-1.644-.07-4.849 0-3.204.013-3.583.07-4.849.149-3.227 1.664-4.771 4.919-4.919 1.266-.057 1.645-.069 4.849-.069zm0-2.163c-3.259 0-3.667.014-4.947.072-4.358.2-6.78 2.618-6.98 6.98-.059 1.281-.073 1.689-.073 4.948 0 3.259.014 3.668.072 4.948.2 4.358 2.618 6.78 6.98 6.98 1.281.058 1.689.072 4.948.072 3.259 0 3.668-.014 4.948-.072 4.354-.2 6.782-2.618 6.979-6.98.059-1.28.073-1.689.073-4.948 0-3.259-.014-3.667-.072-4.947-.196-4.354-2.617-6.78-6.979-6.98-1.281-.059-1.69-.073-4.949-.073zm0 5.838c-3.403 0-6.162 2.759-6.162 6.162s2.759 6.163 6.162 6.163 6.162-2.759 6.162-6.163c0-3.403-2.759-6.162-6.162-6.162zm0 10.162c-2.209 0-4-1.79-4-4 0-2.209 1.791-4 4-4s4 1.791 4 4c0 2.21-1.791 4-4 4zm6.406-11.845c-.796 0-1.441.645-1.441 1.44s.645 1.44 1.441 1.44c.795 0 1.439-.645 1.439-1.44s-.644-1.44-1.439-1.44z" />
            </svg>
            <span>Instagram</span>
          </a>
          <a
            href={siteContact.tiktokUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-2 font-['Montserrat'] text-sm font-medium hover:opacity-80 transition-opacity"
          >
            <svg width="18" height="18" viewBox="0 0 24 24" fill="currentColor" aria-hidden className="shrink-0">
              <path d="M19.59 6.69a4.83 4.83 0 0 1-3.77-4.25V2h-3.45v13.67a2.89 2.89 0 0 1-5.2 1.74 2.89 2.89 0 0 1 2.31-4.64v-3.5a6.67 6.67 0 1 0 5.79 6.61V8.57a8.16 8.16 0 0 0 4.32 1.24V6.69Z" />
            </svg>
            <span>TikTok</span>
          </a>
          <a
            href={siteContact.telegramUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-2 font-['Montserrat'] text-sm font-medium hover:opacity-80 transition-opacity"
          >
            <svg width="18" height="18" viewBox="0 0 24 24" fill="currentColor" aria-hidden className="shrink-0">
              <path d="M11.944 0A12 12 0 0 0 0 12a12 12 0 0 0 12 12 12 12 0 0 0 12-12A12 12 0 0 0 12 0a12 12 0 0 0-.056 0zm4.962 7.224c.1-.002.321.023.465.14a.506.506 0 0 1 .171.325c.016.093.036.306.02.472-.18 1.898-.962 6.502-1.36 8.627-.168.9-.499 1.201-.82 1.23-.696.065-1.225-.46-1.9-.902-1.056-.693-1.653-1.124-2.678-1.8-1.185-.78-.417-1.21.258-1.91.177-.184 3.247-2.977 3.307-3.23.007-.032.014-.15-.056-.212s-.174-.041-.249-.024c-.106.024-1.793 1.14-5.061 3.345-.48.33-.913.49-1.302.48-.428-.008-1.252-.241-1.865-.44-.752-.245-1.349-.374-1.297-.789.027-.216.325-.437.893-.663 3.498-1.524 5.83-2.529 6.998-3.014 3.332-1.386 4.025-1.627 4.476-1.559z" />
            </svg>
            <span>Telegram</span>
          </a>
        </div>
      </div>
    </div>
  );
}

export default function Header() {
  const {
    isSidebarOpen,
    setIsSidebarOpen,
    isSearchOpen,
    setIsSearchOpen,
  } = useAppContext();

  const pathname = usePathname();
  const router = useRouter();
  const { data: session, status: authStatus } = useSession();
  const { items } = useBasket();
  const totalItems = items.reduce((sum, item) => sum + item.quantity, 0);
  const { count: favoritesCount } = useFavorites();
  const { categories } = useCategories();
  const [isLoginModalOpen, setIsLoginModalOpen] = useState(false);
  const [authModalError, setAuthModalError] = useState("");

  useEffect(() => {
    if (typeof window === "undefined") return;
    const params = new URLSearchParams(window.location.search);
    const err = params.get("error");
    if (!err) return;

    const messages: Record<string, string> = {
      OAuthAccountNotLinked:
        "Цей email уже є в системі. Увійдіть через пароль або натисніть Google ще раз — акаунти буде пов’язано.",
      OAuthSignin: "Не вдалося почати вхід через Google. Спробуйте ще раз.",
      OAuthCallback: "Помилка відповіді Google. Спробуйте ще раз.",
      AccessDenied: "Доступ відхилено. Спробуйте інший спосіб входу.",
      Configuration: "Помилка налаштування входу. Зв’яжіться з підтримкою.",
      Default: "Не вдалося увійти. Спробуйте ще раз або увійдіть через email.",
    };

    setAuthModalError(messages[err] || messages.Default!);
    setIsLoginModalOpen(true);

    params.delete("error");
    const qs = params.toString();
    router.replace(qs ? `${pathname}?${qs}` : pathname || "/");
  }, [pathname, router]);

  const [catalogOpen, setCatalogOpen] = useState(false);
  const [hoveredCategoryId, setHoveredCategoryId] = useState<number | null>(null);
  const [subcategories, setSubcategories] = useState<Subcategory[]>([]);
  const [subcategoriesLoading, setSubcategoriesLoading] = useState(false);
  const catalogTimeout = useRef<ReturnType<typeof setTimeout> | null>(null);
  const catalogRef = useRef<HTMLDivElement | null>(null);

  const toggleSidebarMenu = () => {
    setCatalogOpen(false);
    setHoveredCategoryId(null);
    setIsSidebarOpen((open) => !open);
  };

  const scheduleCatalogClose = () => {
    if (catalogTimeout.current) clearTimeout(catalogTimeout.current);
    catalogTimeout.current = setTimeout(() => {
      setCatalogOpen(false);
      setHoveredCategoryId(null);
    }, NAV_MENU_LEAVE_DELAY_MS);
  };

  const cancelCatalogClose = () => {
    if (catalogTimeout.current) {
      clearTimeout(catalogTimeout.current);
      catalogTimeout.current = null;
    }
  };

  useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      if (catalogRef.current && !catalogRef.current.contains(e.target as Node)) {
        setCatalogOpen(false);
        setHoveredCategoryId(null);
      }
    };
    document.addEventListener("mousedown", handleClickOutside);
    return () => document.removeEventListener("mousedown", handleClickOutside);
  }, []);

  useEffect(() => {
    if (hoveredCategoryId === null) {
      setSubcategories([]);
      return;
    }
    const categoryId = hoveredCategoryId;
    setSubcategoriesLoading(true);
    let cancelled = false;
    (async () => {
      try {
        const res = await fetch(`/api/subcategories?parent_category_id=${categoryId}`);
        const data = await res.json();
        if (!cancelled) setSubcategories(Array.isArray(data) ? data : []);
      } catch {
        if (!cancelled) setSubcategories([]);
      } finally {
        if (!cancelled) setSubcategoriesLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [hoveredCategoryId]);

  const [isScrolled, setIsScrolled] = useState(false);
  const isHomePage = pathname === "/";
  const headerTransparent = isHomePage && !isScrolled && !isSidebarOpen;

  useEffect(() => {
    if (!isHomePage) {
      setIsScrolled(false);
      return;
    }
    const handleScroll = () => setIsScrolled(window.scrollY > 20);
    window.addEventListener("scroll", handleScroll, { passive: true });
    handleScroll();
    return () => window.removeEventListener("scroll", handleScroll);
  }, [isHomePage]);

  const shellClass = headerTransparent
    ? "bg-transparent border-transparent shadow-none"
    : "bg-white border-[#E0E0DE] shadow-sm";

  const navToneClass = headerTransparent ? "text-white" : "text-[#1C1C1C]";
  const navHoverClass = headerTransparent
    ? "hover:text-white/75"
    : "hover:text-[var(--site-accent)]";
  const iconHoverClass = headerTransparent
    ? "hover:bg-white/15"
    : "hover:bg-[#F2F2F0]";
  const iconFilterClass = headerTransparent ? "brightness-0 invert" : "";

  return (
    <>
      {/* Коричнева смуга — завжди зверху, не перекриває hero */}
      <div className="fixed top-0 left-0 right-0 z-[var(--z-site-contact-bar)]">
        <TopContactBar />
      </div>

      {/* Навігація — під смугою, на головній прозора над hero */}
      <header
        className={`fixed left-0 right-0 z-[var(--z-site-header)] overflow-visible transition-all duration-300 top-[var(--site-contact-bar-height)]`}
      >
        {/* Десктоп */}
        <div className={`hidden lg:block overflow-visible border-b transition-all duration-300 ${shellClass}`}>
          <div className="relative mx-auto grid max-w-[1920px] min-h-[var(--site-nav-height)] grid-cols-[1fr_auto_1fr] items-center gap-4 overflow-visible px-8 py-2 xl:gap-6 xl:px-12">
            <div className="flex min-w-0 items-center justify-start gap-3 xl:gap-4">
              <HeaderMenuToggle
                isOpen={isSidebarOpen}
                onClick={toggleSidebarMenu}
                className={navToneClass}
              />
              <span
                className={`hidden font-['Montserrat'] text-sm font-bold xl:inline ${navToneClass}`}
              >
                Меню
              </span>

              <nav
                className={`relative flex min-w-0 items-center font-['Montserrat'] text-[15px] font-bold transition-colors ${navToneClass}`}
              >
              <div
                ref={catalogRef}
                className="relative"
                onMouseEnter={() => {
                  cancelCatalogClose();
                  setCatalogOpen(true);
                }}
                onMouseLeave={scheduleCatalogClose}
              >
                <button
                  type="button"
                  className={`inline-flex items-center gap-1.5 whitespace-nowrap font-bold transition-colors ${navHoverClass} ${
                    catalogOpen
                      ? headerTransparent
                        ? "text-white/90"
                        : "text-[var(--site-accent)]"
                      : ""
                  }`}
                  onClick={() => setCatalogOpen((v) => !v)}
                  aria-expanded={catalogOpen}
                >
                  Каталог товарів
                  <svg width="12" height="8" viewBox="0 0 12 8" fill="none" aria-hidden className={`transition-transform ${catalogOpen ? "rotate-180" : ""}`}>
                    <path d="M1 1.5L6 6.5L11 1.5" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
                  </svg>
                </button>

                {catalogOpen && (
                  <div
                    className="absolute top-full left-0 z-50 mt-2 min-w-[280px] rounded-lg border border-[#E0E0DE] bg-white py-3 text-[#1C1C1C] shadow-lg"
                    onMouseEnter={cancelCatalogClose}
                    onMouseLeave={scheduleCatalogClose}
                  >
                    <div className="flex">
                      <div className="w-44 border-r border-[#E0E0DE] py-1">
                        {categories.map((cat) => (
                          <Link
                            key={cat.id}
                            href={`/catalog?categoryId=${cat.id}`}
                            onMouseEnter={() => setHoveredCategoryId(cat.id)}
                            className={`block px-4 py-2 text-sm text-[#1C1C1C] transition-colors hover:bg-[#F2F2F0] hover:text-[#1C1C1C] ${
                              hoveredCategoryId === cat.id
                                ? "bg-[#F2F2F0] font-medium text-[var(--site-accent)]"
                                : ""
                            }`}
                            onClick={() => setCatalogOpen(false)}
                          >
                            {cat.name}
                          </Link>
                        ))}
                      </div>
                      <div className="min-w-[160px] flex-1 px-2 py-1">
                        {subcategoriesLoading ? (
                          <p className="px-3 py-2 text-sm text-black/50">Завантаження…</p>
                        ) : subcategories.length > 0 ? (
                          subcategories.map((sub) => (
                            <Link
                              key={sub.id}
                              href={`/catalog?subcategory=${encodeURIComponent(sub.name)}`}
                              className="block rounded px-3 py-2 text-sm text-[#1C1C1C] transition-colors hover:bg-[#F2F2F0]"
                              onClick={() => setCatalogOpen(false)}
                            >
                              {sub.name}
                            </Link>
                          ))
                        ) : hoveredCategoryId ? (
                          <Link
                            href={`/catalog?categoryId=${hoveredCategoryId}`}
                            className="block px-3 py-2 text-sm font-medium text-[var(--site-accent)] underline"
                            onClick={() => setCatalogOpen(false)}
                          >
                            Переглянути всі
                          </Link>
                        ) : (
                          <p className="px-3 py-2 text-sm text-black/45">Оберіть категорію</p>
                        )}
                      </div>
                    </div>
                    <Link
                      href="/catalog"
                      className="mx-3 mt-2 block border-t border-[#E0E0DE] pt-2 text-sm font-medium text-[var(--site-accent)] hover:underline"
                      onClick={() => setCatalogOpen(false)}
                    >
                      Весь каталог
                    </Link>
                  </div>
                )}
              </div>
              </nav>
            </div>

            <BrandLogo
              variant={headerTransparent ? "onHero" : "default"}
              className="relative z-10 justify-self-center translate-y-1"
            />

            <div className="flex min-w-0 items-center justify-end gap-2 xl:gap-3">
              <button
                type="button"
                onClick={() => setIsSearchOpen(true)}
                className={`flex h-10 max-w-[240px] shrink-0 items-center gap-2 rounded-full px-4 transition-colors min-w-[160px] xl:min-w-[200px] ${
                  headerTransparent
                    ? "bg-white/15 text-white/90 backdrop-blur-sm hover:bg-white/25"
                    : "bg-[#EAEAE8] text-[#1C1C1C]/60 hover:bg-[#E0E0DE]"
                }`}
                aria-label="Пошук"
              >
                <Image
                  src={ICON_SEARCH}
                  alt=""
                  width={18}
                  height={18}
                  className={`h-[18px] w-[18px] shrink-0 ${headerTransparent ? "brightness-0 invert opacity-90" : "opacity-60"}`}
                />
                <span className="font-['Montserrat'] text-sm font-bold">Пошук</span>
              </button>

              <div className="flex shrink-0 items-center gap-2">
                {authStatus === "authenticated" && session?.user ? (
                  <Link
                    href="/profile"
                    className={`relative flex h-11 w-11 items-center justify-center rounded-full transition-colors ${iconHoverClass}`}
                    aria-label="Особистий кабінет"
                    title={session.user.name || session.user.email || "Кабінет"}
                  >
                    <svg
                      className={`h-5 w-5 ${headerTransparent ? "text-white" : "text-[#1C1C1C]"}`}
                      fill="none"
                      stroke="currentColor"
                      viewBox="0 0 24 24"
                      aria-hidden
                    >
                      <path
                        strokeLinecap="round"
                        strokeLinejoin="round"
                        strokeWidth={1.8}
                        d="M15.75 6a3.75 3.75 0 11-7.5 0 3.75 3.75 0 017.5 0zM4.501 20.118a7.5 7.5 0 0114.998 0A17.933 17.933 0 0112 21.75c-2.676 0-5.216-.584-7.499-1.632z"
                      />
                    </svg>
                  </Link>
                ) : (
                  <button
                    type="button"
                    onClick={() => setIsLoginModalOpen(true)}
                    className={`relative flex h-11 w-11 items-center justify-center rounded-full transition-colors ${iconHoverClass}`}
                    aria-label="Увійти в кабінет"
                  >
                    <svg
                      className={`h-5 w-5 ${headerTransparent ? "text-white" : "text-[#1C1C1C]"}`}
                      fill="none"
                      stroke="currentColor"
                      viewBox="0 0 24 24"
                      aria-hidden
                    >
                      <path
                        strokeLinecap="round"
                        strokeLinejoin="round"
                        strokeWidth={1.8}
                        d="M15.75 6a3.75 3.75 0 11-7.5 0 3.75 3.75 0 017.5 0zM4.501 20.118a7.5 7.5 0 0114.998 0A17.933 17.933 0 0112 21.75c-2.676 0-5.216-.584-7.499-1.632z"
                      />
                    </svg>
                  </button>
                )}
                <Link
                  href="/cart"
                  className={`relative flex h-11 w-11 items-center justify-center rounded-full transition-colors ${iconHoverClass}`}
                  aria-label="Кошик"
                >
                  <Image src={ICON_CART} alt="" width={23} height={21} className={`h-5 w-auto ${iconFilterClass}`} />
                  {totalItems > 0 && (
                    <span className="absolute top-0.5 right-0.5 flex h-[18px] min-w-[18px] items-center justify-center rounded-full bg-[var(--site-accent)] px-1 text-[10px] font-bold text-white">
                      {totalItems > 99 ? "99+" : totalItems}
                    </span>
                  )}
                </Link>
                <Link
                  href="/favorites"
                  className={`relative flex h-11 w-11 items-center justify-center rounded-full transition-colors ${iconHoverClass}`}
                  aria-label="Вішлист"
                >
                  <Image src={ICON_LIKE} alt="" width={20} height={19} className={`h-5 w-auto ${iconFilterClass}`} />
                  {favoritesCount > 0 && (
                    <span className="absolute top-0.5 right-0.5 flex h-[18px] min-w-[18px] items-center justify-center rounded-full bg-[var(--site-accent)] px-1 text-[10px] font-bold text-white">
                      {favoritesCount > 99 ? "99+" : favoritesCount}
                    </span>
                  )}
                </Link>
              </div>
            </div>
          </div>
        </div>

        {/* Мобільний */}
        <div className={`lg:hidden overflow-visible border-b transition-all duration-300 ${shellClass}`}>
          <div className="relative flex min-h-[var(--site-nav-height)] items-center overflow-visible px-3 py-1.5 sm:px-4">
            <HeaderMenuToggle
              isOpen={isSidebarOpen}
              onClick={toggleSidebarMenu}
              className={`relative z-10 ${navToneClass}`}
            />

            <div className="pointer-events-none absolute inset-0 flex items-center justify-center px-14 sm:px-16">
              <BrandLogo
                compact
                variant={headerTransparent ? "onHero" : "default"}
                className="pointer-events-auto max-w-[min(52vw,12rem)] translate-y-1"
                onNavigate={() => isSidebarOpen && setIsSidebarOpen(false)}
              />
            </div>

            <div className="relative z-10 ml-auto flex shrink-0 items-center gap-1">
              <button
                type="button"
                onClick={() => setIsSearchOpen(true)}
                className={`flex h-10 items-center gap-1.5 px-3 rounded-full transition-colors ${
                  headerTransparent
                    ? "bg-white/15 text-white backdrop-blur-sm"
                    : "bg-[#EAEAE8] text-[#1C1C1C]/70"
                }`}
                aria-label="Пошук"
              >
                <Image
                  src={ICON_SEARCH}
                  alt=""
                  width={16}
                  height={16}
                  className={`h-4 w-4 shrink-0 ${headerTransparent ? "brightness-0 invert" : "opacity-70"}`}
                />
                <span className="text-xs font-['Montserrat'] font-bold hidden xs:inline">Пошук</span>
              </button>
              {authStatus === "authenticated" && session?.user ? (
                <Link
                  href="/profile"
                  className="relative flex h-10 w-10 items-center justify-center"
                  aria-label="Особистий кабінет"
                >
                  <svg
                    className={`h-[18px] w-[18px] ${headerTransparent ? "text-white" : "text-[#1C1C1C]"}`}
                    fill="none"
                    stroke="currentColor"
                    viewBox="0 0 24 24"
                    aria-hidden
                  >
                    <path
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      strokeWidth={1.8}
                      d="M15.75 6a3.75 3.75 0 11-7.5 0 3.75 3.75 0 017.5 0zM4.501 20.118a7.5 7.5 0 0114.998 0A17.933 17.933 0 0112 21.75c-2.676 0-5.216-.584-7.499-1.632z"
                    />
                  </svg>
                </Link>
              ) : (
                <button
                  type="button"
                  onClick={() => setIsLoginModalOpen(true)}
                  className="relative flex h-10 w-10 items-center justify-center"
                  aria-label="Увійти в кабінет"
                >
                  <svg
                    className={`h-[18px] w-[18px] ${headerTransparent ? "text-white" : "text-[#1C1C1C]"}`}
                    fill="none"
                    stroke="currentColor"
                    viewBox="0 0 24 24"
                    aria-hidden
                  >
                    <path
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      strokeWidth={1.8}
                      d="M15.75 6a3.75 3.75 0 11-7.5 0 3.75 3.75 0 017.5 0zM4.501 20.118a7.5 7.5 0 0114.998 0A17.933 17.933 0 0112 21.75c-2.676 0-5.216-.584-7.499-1.632z"
                    />
                  </svg>
                </button>
              )}
              <Link
                href="/favorites"
                className="relative flex h-10 w-10 items-center justify-center"
                aria-label="Вішлист"
              >
                <Image src={ICON_LIKE} alt="" width={20} height={19} className={`h-[18px] w-auto ${iconFilterClass}`} />
                {favoritesCount > 0 && (
                  <span className="absolute top-0 right-0 min-w-[16px] h-4 px-0.5 flex items-center justify-center text-[9px] font-bold text-white bg-[var(--site-accent)] rounded-full">
                    {favoritesCount > 99 ? "99+" : favoritesCount}
                  </span>
                )}
              </Link>
              <Link
                href="/cart"
                className={`relative flex h-10 w-10 items-center justify-center rounded-full transition-colors ${iconHoverClass}`}
                aria-label="Кошик"
              >
                <Image src={ICON_CART} alt="" width={23} height={21} className={`h-[18px] w-auto ${iconFilterClass}`} />
                {totalItems > 0 && (
                  <span className="absolute top-0 right-0 min-w-[16px] h-4 px-0.5 flex items-center justify-center text-[9px] font-bold text-white bg-[var(--site-accent)] rounded-full">
                    {totalItems}
                  </span>
                )}
              </Link>
            </div>
          </div>
        </div>
      </header>

      <SidebarMenu isOpen={isSidebarOpen} setIsOpen={setIsSidebarOpen} />
      <SidebarSearch isOpen={isSearchOpen} setIsOpen={setIsSearchOpen} />
      <LoginModal
        isOpen={isLoginModalOpen}
        onClose={() => {
          setIsLoginModalOpen(false);
          setAuthModalError("");
        }}
        redirectAfterLogin="/profile"
        initialError={authModalError}
      />
    </>
  );
}
