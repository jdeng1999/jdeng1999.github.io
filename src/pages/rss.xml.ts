import rss from "@astrojs/rss";
import { getCollection } from "astro:content";
import { getEntryPath } from "@/utils/contentEntry";
import getSortedPosts from "@/utils/getSortedPosts";
import { getLocalizedTitle } from "@/utils/localizedTitle";
import { SITE } from "@/config";

export async function generateLocaleRss(locale: "en" | "zh") {
  const prefix = locale === "zh" ? "/zh" : "";
  const isMatchingLocale = (id: string) =>
    locale === "zh" ? id.startsWith("zh/") : !id.startsWith("zh/");

  const [blogPosts, galleryPosts] = await Promise.all([
    getCollection("blog", ({ id }) => isMatchingLocale(id)),
    SITE.showGalleries && SITE.showGalleriesInIndex
      ? getCollection("galleries", ({ id }) => isMatchingLocale(id))
      : Promise.resolve([]),
  ]);
  const sortedPosts = getSortedPosts([...blogPosts, ...galleryPosts]);
  return rss({
    title: SITE.title,
    description: SITE.desc,
    site: SITE.website,
    items: sortedPosts.map(entry => ({
      link: `${prefix}${getEntryPath(entry)}`,
      title: getLocalizedTitle(entry.id, entry.data.title, locale),
      description: entry.data.description,
      pubDate: new Date(
        "modDatetime" in entry.data && entry.data.modDatetime
          ? entry.data.modDatetime
          : entry.data.pubDatetime
      ),
    })),
  });
}

export const GET = () => generateLocaleRss("en");
