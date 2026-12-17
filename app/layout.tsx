import type { Metadata } from "next";
import { Fredoka, Nunito, Geist_Mono } from "next/font/google";
import "./globals.css";
import Navbar from "@/app/components/navbar";
import SiteTerminal from "@/app/components/site-terminal";
import { ThemeProvider } from "@/components/theme-provider";

// Rounded, friendly fonts: Fredoka for headings, Nunito for body text
const fredoka = Fredoka({
    variable: "--font-fredoka",
    subsets: ["latin"],
});

const nunito = Nunito({
    variable: "--font-nunito",
    subsets: ["latin"],
});

const geistMono = Geist_Mono({
    variable: "--font-geist-mono",
    subsets: ["latin"],
});

export const metadata: Metadata = {
    title: "Javiz — See Code in Action",
    description: "A visual playground where kids learn algorithms through animations and interactive code.",
};

export default function RootLayout({
    children,
}: Readonly<{
    children: React.ReactNode;
}>) {
    return (
        <html
            lang="en"
            className={`${fredoka.variable} ${nunito.variable} ${geistMono.variable} h-full antialiased`}
            suppressHydrationWarning
        >
            <head>
                <script dangerouslySetInnerHTML={{ __html: `
                    (function(){
                        try {
                            var t = localStorage.getItem('theme');
                            var d = document.documentElement;
                            if (t === 'dark') { d.classList.add('dark'); d.style.colorScheme = 'dark'; }
                            else if (t === 'terminal') { d.classList.add('terminal'); d.style.colorScheme = 'dark'; }
                            else { d.classList.remove('dark'); d.style.colorScheme = 'light'; }
                        } catch(e) { /* stay light */ }
                    })();
                `}} />
            </head>
            <body className="min-h-full flex flex-col">
                <ThemeProvider
                    attribute="class"
                    defaultTheme="light"
                    themes={["light", "dark", "terminal"]}
                    enableSystem={false}
                    disableTransitionOnChange
                >
                    <a
                        href="#main"
                        className="sr-only focus:not-sr-only focus:fixed focus:top-3 focus:left-3 focus:z-[100] focus:rounded-full focus:bg-primary focus:px-5 focus:py-2 focus:text-primary-foreground"
                    >
                        Skip to content
                    </a>
                    <Navbar />
                    <main id="main" className="flex flex-col flex-1">
                        {children}
                    </main>
                    <SiteTerminal />
                </ThemeProvider>
            </body>
        </html>
    );
}
