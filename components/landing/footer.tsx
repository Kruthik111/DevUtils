import Link from "next/link";

const links = [
  { label: "GitHub", href: "https://github.com/Kruthik111" },
  { label: "X", href: "https://x.com/Kruth1k" },
  { label: "LinkedIn", href: "https://www.linkedin.com/in/kruthik-s-9381b225b" },
];

export function Footer() {
  return (
    <footer className="border-t border-border px-4 md:px-8 py-4 flex flex-wrap items-center justify-between gap-x-6 gap-y-2 text-sm text-foreground/60">
      <p>
        © {new Date().getFullYear()} DevUtils · Built by Kruthik
      </p>
      <nav aria-label="Footer" className="flex items-center gap-4">
        <Link href="/feedback" className="hover:text-foreground transition-colors">
          Feedback
        </Link>
        {links.map((l) => (
          <a
            key={l.label}
            href={l.href}
            target="_blank"
            rel="noopener noreferrer"
            className="hover:text-foreground transition-colors"
          >
            {l.label}
          </a>
        ))}
      </nav>
    </footer>
  );
}
