import { pageMetadata } from "@/lib/seo";

export const metadata = pageMetadata({
    title: "Better Prompts – AI Prompt Library",
    description:
        "A curated collection of the best AI prompts for writing, development, image generation, learning and social media. Copy and paste instantly.",
    path: "/better-prompts",
    keywords: [
        "AI prompts",
        "ChatGPT prompts",
        "Claude prompts",
        "Cursor AI prompts",
        "Midjourney prompts",
        "developer prompts",
        "prompt engineering",
    ],
});

export default function BetterPromptsLayout({ children }: { children: React.ReactNode }) {
    return children;
}
