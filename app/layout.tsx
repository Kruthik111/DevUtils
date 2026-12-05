import type { Metadata } from "next";
import { Geist, Geist_Mono } from "next/font/google";
import "./globals.css";
import { ThemeProvider } from "@/components/providers/theme-provider";
import { AuthProvider } from "@/components/providers/auth-provider";
import { LayoutWrapper } from "@/components/layout/layout-wrapper";
import { ThemeSync } from "@/components/providers/theme-sync";
import { Toaster } from "sonner";
import Script from "next/script";
import { NotesProvider } from "@/components/providers/notes-provider";
import { siteUrl } from "@/lib/seo";

const geistSans = Geist({
  variable: "--font-geist-sans",
  subsets: ["latin"],
});

const geistMono = Geist_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin"],
});

export const metadata: Metadata = {
  metadataBase: new URL(siteUrl),
  applicationName: "DevUtils",
  category: "technology",
  title: {
    default: "DevUtils – Free Online Developer Tools",
    template: "%s | DevUtils",
  },
  description:
    "Free online developer tools: JSON formatter & validator, URL encoder/decoder, QR code generator, README markdown preview, notes, and more.",
  keywords: [
    "developer tools",
    "JSON formatter",
    "URL decoder",
    "QR code generator",
    "markdown preview",
    "online dev utils",
    "JSON stringify",
    "task manager",
    "developer notes",
  ],
  robots: { index: true, follow: true },
  openGraph: {
    title: "DevUtils – Free Online Developer Tools",
    description:
      "JSON formatter, URL decoder, QR code generator, README preview, notes, task manager and more, free in your browser.",
    url: "/",
    siteName: "DevUtils",
    type: "website",
    locale: "en_US",
    images: [{ url: "/appdesktoppreview.png", alt: "DevUtils – developer tools" }],
  },
  twitter: {
    card: "summary_large_image",
    title: "DevUtils – Free Online Developer Tools",
    description:
      "JSON formatter, URL decoder, QR code generator, README preview, notes, task manager and more.",
    images: ["/appdesktoppreview.png"],
  },
  manifest: "/manifest.json",
  appleWebApp: {
    capable: true,
    statusBarStyle: "default",
    title: "DevUtils",
  },
  icons: {
    icon: "/logo.png",
    shortcut: "/logo.png",
    apple: "/logo.png",
  },
};

export const viewport = {
  themeColor: "#000000",
  width: "device-width",
  initialScale: 1,
  maximumScale: 1,
  userScalable: false,
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en" suppressHydrationWarning>
      <head>
        <link rel="manifest" href="/manifest.json" />
        <link rel="apple-touch-icon" href="/logo.png" />
        <meta name="theme-color" content="#3b3b3b" />
        <meta name="mobile-web-app-capable" content="yes" />
        <meta name="apple-mobile-web-app-capable" content="yes" />
        <meta name="apple-mobile-web-app-status-bar-style" content="default" />
        <meta name="apple-mobile-web-app-title" content="DevUtils" />
        <meta name="viewport" content="width=device-width, initial-scale=1.0, maximum-scale=1.0, user-scalable=no" />
      </head>
      <body
        className={`${geistSans.variable} ${geistMono.variable} antialiased`}
        suppressHydrationWarning
      >
        <ThemeProvider defaultTheme="light">
          <AuthProvider>
            <ThemeSync />
            <NotesProvider>
              <LayoutWrapper>{children}</LayoutWrapper>
            </NotesProvider>
          </AuthProvider>
        </ThemeProvider>
        <Toaster position="top-right" richColors closeButton />
        <Script id="register-sw" strategy="afterInteractive">
          {`
            if ('serviceWorker' in navigator) {
              // Unregister service worker on localhost to avoid chunk loading issues
              // Network IP (192.168.x.x) can keep the service worker since it works there
              if (window.location.hostname === 'localhost' || window.location.hostname === '127.0.0.1') {
                navigator.serviceWorker.getRegistrations().then((registrations) => {
                  registrations.forEach((registration) => {
                    registration.unregister();
                  });
                });
              } else {
                // Register service worker for network IP and production
                window.addEventListener('load', () => {
                  navigator.serviceWorker.register('/sw.js')
                    .then((registration) => {
                      console.log('SW registered: ', registration);
                    })
                    .catch((registrationError) => {
                      console.log('SW registration failed: ', registrationError);
                    });
                });
              }
            }
          `}
        </Script>
      </body>
    </html>
  );
}
