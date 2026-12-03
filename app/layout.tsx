import type { Metadata } from "next";
import { Geist, Geist_Mono } from "next/font/google";
import "./globals.css";
import Navbar from "@/app/components/navbar";
import { ThemeProvider } from "@/components/theme-provider";

const geistSans = Geist({
    variable: "--font-geist-sans",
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
            className={`${geistSans.variable} ${geistMono.variable} h-full antialiased`}
            suppressHydrationWarning
        >
            <head>
                <script dangerouslySetInnerHTML={{ __html: `
                    (function(){
                        try {
                            var t = localStorage.getItem('theme');
                            var d = document.documentElement;
                            if (t === 'light') { d.classList.remove('dark'); d.style.colorScheme = 'light'; }
                            else { d.classList.add('dark'); d.style.colorScheme = 'dark'; }
                        } catch(e) { document.documentElement.classList.add('dark'); }
                    })();
                `}} />
            </head>
            <body className="min-h-full flex flex-col">
                <ThemeProvider
                    attribute="class"
                    defaultTheme="dark"
                    enableSystem={false}
                    disableTransitionOnChange
                >
                    <Navbar />
                    {children}
                </ThemeProvider>
            </body>
        </html>
    );
}
