import type { Metadata } from "next";
import { pageMetadata } from "@/lib/seo";

const GAMES: Record<string, { title: string; description: string; keywords: string[] }> = {
    "tic-tac-toe": {
        title: "Tic-tac-toe – Play Online & Climb the Leaderboard",
        description: "Play Tic-tac-toe online for free. Win 3 points, draw 1, and climb the global leaderboard.",
        keywords: ["tic tac toe online", "play tic tac toe", "free browser game", "leaderboard game"],
    },
    "typing-test": {
        title: "Typing Speed Test – Check Your WPM",
        description: "Free online typing speed test. Measure your words per minute and accuracy, then compete on the leaderboard.",
        keywords: ["typing test", "typing speed test", "WPM test", "typing practice", "words per minute"],
    },
};

export async function generateMetadata({ params }: { params: Promise<{ game: string }> }): Promise<Metadata> {
    const { game } = await params;
    const g = GAMES[game];
    return g ? pageMetadata({ ...g, path: `/games/${game}` }) : {};
}

export default function GameLayout({ children }: { children: React.ReactNode }) {
    return children;
}
