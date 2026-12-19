import type { Metadata } from "next";
import "./globals.css";
import { ThemeProvider } from "@/lib/theme";
import { LanguageProvider } from "@/lib/i18n";
import { DashboardLayout } from "@/components/layout/DashboardLayout";

export const metadata: Metadata = {
  title: "SatQuery AI | Satellite Intelligence Platform",
  description: "Interactive Vision-Language Assistant for Multimodal Remote Sensing Image Analysis through Natural Language Text Queries",
  icons: {
    icon: [
      { url: "/icon.svg", type: "image/svg+xml" },
      { url: "/favicon.ico", sizes: "any" },
      { url: "/favicon.png", type: "image/png" },
    ],
    shortcut: "/icon.svg",
    apple: "/apple-touch-icon.png",
  },
};

const THEME_INIT_SCRIPT = `
(function() {
  try {
    var t = localStorage.getItem('satquery-theme') || 'light';
    var dark = t === 'dark' || (t === 'auto' && window.matchMedia('(prefers-color-scheme: dark)').matches);
    if (dark) {
      document.documentElement.classList.add('dark');
    } else {
      document.documentElement.classList.remove('dark');
    }
  } catch (e) {}
})();
`;

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="en" className="overflow-x-hidden" suppressHydrationWarning>
      <head>
        <meta name="viewport" content="width=device-width, initial-scale=1" />
        <script dangerouslySetInnerHTML={{ __html: THEME_INIT_SCRIPT }} />
      </head>
      <body className="min-h-screen overflow-x-hidden bg-background text-foreground antialiased selection:bg-teal-500/20 selection:text-teal-700">
        <ThemeProvider>
          <LanguageProvider>
            <DashboardLayout>
              {children}
            </DashboardLayout>
          </LanguageProvider>
        </ThemeProvider>
      </body>
    </html>
  );
}
