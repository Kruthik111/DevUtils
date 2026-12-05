import { pageMetadata } from "@/lib/seo";

export const metadata = pageMetadata({
    title: "API Load Tester – HTTP Benchmark Tool",
    description:
        "Load test HTTP endpoints from your browser. Fire concurrent requests and measure latency, throughput and error rates.",
    path: "/load-test",
    keywords: [
        "API load testing",
        "HTTP benchmark",
        "load tester online",
        "API performance test",
        "latency test",
    ],
});

export default function LoadTestLayout({ children }: { children: React.ReactNode }) {
    return children;
}
