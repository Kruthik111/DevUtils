import { pageMetadata } from "@/lib/seo";

export const metadata = pageMetadata({
    title: "Feedback – Help Improve DevUtils",
    description:
        "Send feedback, report bugs and suggest new developer tools for DevUtils.",
    path: "/feedback",
    keywords: [
        "DevUtils feedback",
        "feature request",
        "report a bug",
    ],
});

export default function FeedbackLayout({ children }: { children: React.ReactNode }) {
    return children;
}
