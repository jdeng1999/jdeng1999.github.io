import type { APIRoute } from "astro";
import { getCollection, type CollectionEntry } from "astro:content";
import { getPath } from "@/utils/getPath";
import { generateOgImageForPost } from "@/utils/generateOgImages";
import postFilter from "@/utils/postFilter";
import { SITE } from "@/config";

export async function getStaticPaths() {
  if (!SITE.dynamicOgImage) {
    return [];
  }

  const posts = await getCollection("blog").then(p =>
    p.filter(post => postFilter(post) && !post.data.ogImage)
  );

  // Prefer a native Chinese entry when both locales share a slug. English
  // entries remain the fallback for the posts that are English-only.
  const postsBySlug = new Map<string, CollectionEntry<"blog">>();
  for (const post of posts) {
    const slug = getPath(post.id, post.filePath, false);
    const existing = postsBySlug.get(slug);
    if (!existing || post.id.startsWith("zh/")) {
      postsBySlug.set(slug, post);
    }
  }

  return [...postsBySlug].map(([slug, post]) => ({
    params: { slug },
    props: post,
  }));
}

export const GET: APIRoute = async ({ props }) => {
  if (!SITE.dynamicOgImage) {
    return new Response(null, {
      status: 404,
      statusText: "Not found",
    });
  }

  const buffer = await generateOgImageForPost(props as CollectionEntry<"blog">);
  return new Response(new Uint8Array(buffer), {
    headers: { "Content-Type": "image/png" },
  });
};
