import type { MetadataRoute } from "next";
import { siteUrl } from "@/lib/seo";

export const baseUrl = siteUrl;

// Public pages only — anything behind auth is left out
const routes = ["", "/json-tools", "/qr-generator", "/quick-share", "/tasks", "/better-prompts", "/readme-preview", "/notes", "/games/tic-tac-toe", "/games/typing-test"];

export default function sitemap(): MetadataRoute.Sitemap {
  return routes.map((route) => ({
    url: `${baseUrl}${route}`,
    changeFrequency: "weekly",
    priority: route === "" ? 1 : 0.8,
  }));
}
