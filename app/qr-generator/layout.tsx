import { pageMetadata } from "@/lib/seo";

export const metadata = pageMetadata({
    title: "QR Code Generator – Free Online QR Maker",
    description:
        "Generate QR codes online for free. Create QR codes for URLs and text, style them, and download as PNG, PDF or a printable sheet. No sign-up required.",
    path: "/qr-generator",
    keywords: [
        "QR code generator",
        "free QR code generator",
        "QR code maker",
        "generate QR code online",
        "URL to QR code",
        "printable QR code",
        "download QR code PNG PDF",
    ],
});

export default function QrGeneratorLayout({ children }: { children: React.ReactNode }) {
    return children;
}
