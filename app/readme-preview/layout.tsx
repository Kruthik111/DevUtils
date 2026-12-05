import { pageMetadata } from "@/lib/seo";

export const metadata = pageMetadata({
    title: "README Preview – Online Markdown Editor & Live Previewer",
    description:
        "Free online README and Markdown previewer. Write GitHub-flavored Markdown and see a live rendered preview with headings, tables, code blocks and inline formatting. No sign-up.",
    path: "/readme-preview",
    keywords: [
        "README preview",
        "markdown previewer",
        "markdown editor online",
        "GitHub README editor",
        "GitHub flavored markdown",
        "markdown to HTML",
        "live markdown preview",
        "README.md generator",
    ],
});

export default function ReadmePreviewLayout({ children }: { children: React.ReactNode }) {
    return children;
}
