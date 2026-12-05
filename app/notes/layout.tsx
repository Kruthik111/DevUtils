import { pageMetadata } from "@/lib/seo";

export const metadata = pageMetadata({
    title: "Developer Notes – Encrypted Snippets & Links",
    description:
        "Keep developer notes, code snippets, commands and links organized in groups and tabs, encrypted at rest, with one-click copy.",
    path: "/notes",
    keywords: [
        "developer notes",
        "code snippet manager",
        "encrypted notes",
        "notes app for developers",
        "save code snippets",
        "online notepad",
    ],
});

export default function NotesLayout({ children }: { children: React.ReactNode }) {
    return children;
}
