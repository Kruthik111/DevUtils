import { pageMetadata } from "@/lib/seo";

export const metadata = pageMetadata({
    title: "Task Manager – Simple Online To-Do List",
    description:
        "Free online task manager and to-do list. Add tasks, set priorities, filter and sort them, and track progress. Fast, simple and private in your browser.",
    path: "/tasks",
    keywords: [
        "task manager",
        "to-do list online",
        "todo app",
        "task tracker",
        "free task manager",
        "simple to-do list",
        "productivity tool",
    ],
});

export default function TasksLayout({ children }: { children: React.ReactNode }) {
    return children;
}
