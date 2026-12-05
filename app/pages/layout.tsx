import { pageMetadata } from "@/lib/seo";

export const metadata = pageMetadata({
    title: "API Pages – Custom API-Powered Pages",
    description:
        "Build and manage custom pages powered by your own API configurations.",
    path: "/pages",
    keywords: [
        "API pages",
        "API dashboard builder",
        "custom API pages",
    ],
});

export default function ApiPagesLayout({ children }: { children: React.ReactNode }) {
    return children;
}
