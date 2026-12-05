import { pageMetadata } from "@/lib/seo";

export const metadata = pageMetadata({
    title: "API Tester – Online REST Client",
    description:
        "Test REST APIs online: send GET, POST, PUT and DELETE requests, manage environments and variables, and import requests from cURL.",
    path: "/api",
    keywords: [
        "API tester",
        "REST client online",
        "HTTP request tester",
        "Postman alternative",
        "cURL to request",
        "API testing tool",
    ],
});

export default function ApiTesterLayout({ children }: { children: React.ReactNode }) {
    return children;
}
