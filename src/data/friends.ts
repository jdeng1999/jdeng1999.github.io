import type { ImageMetadata } from "astro";
// GitHub avatar of github.com/jdeng1999.
import githubAvatar from "@/assets/images/friends/avatars/github.webp";
// Official Devosfera mark from 0xdres/astro-devosfera (public/favicon.svg).
import devosferaAvatar from "@/assets/images/friends/avatars/devosfera.webp";
// GitHub avatar of Andrés Ujpán (github.com/0xdres), the Devosfera author.
import andresUjpanAvatar from "@/assets/images/friends/avatars/andres-ujpan.webp";

export type FriendLocale = "en" | "zh";

/** Text shared by every locale, or translated per locale. */
export type LocalizedText = string | Record<FriendLocale, string>;

export type Friend = {
  /** Stable key used for rendering and anchors. */
  id: string;
  name: LocalizedText;
  url: string;
  description?: LocalizedText;
  /** Local image import (preferred) or an absolute URL. Falls back to initials. */
  avatar?: ImageMetadata | string;
  category?: LocalizedText;
  /** Hide an entry without deleting it. Defaults to true. */
  enabled?: boolean;
  /** Lower values appear first; entries without a value follow, sorted by name. */
  order?: number;
};

export type ResolvedFriend = {
  id: string;
  name: string;
  url: string;
  description?: string;
  avatar?: ImageMetadata | string;
  category?: string;
};

/**
 * Friend links shown on /friends.
 *
 * To add a site: import its avatar under src/assets/images/friends/avatars/,
 * append an entry below and give it an `order` value. Omit `avatar` to use the
 * built-in monogram fallback; omit `description` or `category` to hide them.
 */
export const friends: Friend[] = [
  {
    id: "github",
    name: "GitHub",
    url: "https://github.com/jdeng1999",
    description: {
      en: "My open-source projects and code.",
      zh: "我的开源项目与代码。",
    },
    avatar: githubAvatar,
    category: {
      en: "Personal profile",
      zh: "个人主页",
    },
    order: 1,
  },
  {
    id: "devosfera",
    name: "Devosfera",
    url: "https://devosfera.vercel.app/",
    description: {
      en: "A minimal, elegant Astro theme, live on its creator's personal blog.",
      zh: "一款简约优雅的 Astro 主题，运行在作者的个人博客上。",
    },
    avatar: devosferaAvatar,
    category: {
      en: "Website / Theme",
      zh: "网站 / 主题",
    },
    order: 2,
  },
  {
    id: "devosfera-blog",
    name: "Devosfera Blog",
    url: "https://devosfera-blog.vercel.app/",
    description: {
      en: "The clean live demo of the Astro Devosfera theme.",
      zh: "Astro Devosfera 主题的纯净在线演示。",
    },
    avatar: andresUjpanAvatar,
    category: {
      en: "Theme demo",
      zh: "主题演示",
    },
    order: 3,
  },
];

const resolveLocalizedText = (
  value: LocalizedText | undefined,
  locale: FriendLocale
): string | undefined => {
  if (value === undefined) return undefined;
  const text = typeof value === "string" ? value : value[locale] || value.en;
  const trimmed = text?.trim();
  return trimmed || undefined;
};

export const getFriendName = (friend: Friend, locale: FriendLocale): string =>
  resolveLocalizedText(friend.name, locale) ?? friend.id;

/** Visible friend links in display order, with localized and trimmed text. */
export const getFriends = (locale: FriendLocale): ResolvedFriend[] =>
  friends
    .map((friend, index) => ({ friend, index }))
    .filter(({ friend }) => friend.enabled !== false)
    .sort((a, b) => {
      const orderA = a.friend.order ?? Number.POSITIVE_INFINITY;
      const orderB = b.friend.order ?? Number.POSITIVE_INFINITY;
      if (orderA !== orderB) return orderA - orderB;
      return (
        getFriendName(a.friend, "en").localeCompare(
          getFriendName(b.friend, "en")
        ) || a.index - b.index
      );
    })
    .map(({ friend }) => ({
      id: friend.id,
      name: getFriendName(friend, locale),
      url: friend.url,
      description: resolveLocalizedText(friend.description, locale),
      avatar: friend.avatar,
      category: resolveLocalizedText(friend.category, locale),
    }));

/** One or two initials used by the monogram fallback avatar. */
export const getFriendInitials = (name: string): string => {
  const words = name.trim().split(/\s+/).filter(Boolean);
  if (words.length === 0) return "?";
  return words
    .slice(0, 2)
    .map(word => Array.from(word)[0]?.toLocaleUpperCase() ?? "")
    .join("");
};
