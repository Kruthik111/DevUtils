import { pageMetadata } from "@/lib/seo";

export const metadata = pageMetadata({
    title: "Quick Share – P2P File & Text Sharing",
    description:
        "Share files and text directly between devices with encrypted peer-to-peer transfer. No upload, no account, nothing stored on a server.",
    path: "/quick-share",
    keywords: [
        "P2P file sharing",
        "share files online",
        "peer to peer file transfer",
        "send files between devices",
        "WebRTC file sharing",
        "encrypted file sharing",
    ],
});

export default function QuickShareLayout({ children }: { children: React.ReactNode }) {
    return children;
}
