import { pageMetadata } from "@/lib/seo";

export const metadata = pageMetadata({
    title: "JSON Formatter, Validator, Stringify & URL Decoder",
    description:
        "Free online JSON formatter and validator. Prettify, minify, stringify and sort JSON keys, plus URL encode and decode strings instantly in your browser.",
    path: "/json-tools",
    keywords: [
        "JSON formatter",
        "JSON validator",
        "JSON beautifier",
        "JSON prettify",
        "JSON minify",
        "JSON stringify online",
        "sort JSON keys",
        "URL decoder",
        "URL encoder",
        "JSON parser online",
    ],
});

export default function JsonToolsLayout({ children }: { children: React.ReactNode }) {
    return children;
}
