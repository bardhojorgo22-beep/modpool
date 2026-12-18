import type { Metadata, Viewport } from 'next';
import { Inter, JetBrains_Mono, Space_Grotesk } from 'next/font/google';
import './globals.css';

const space = Space_Grotesk({ subsets: ['latin'], variable: '--font-space', weight: ['400', '500', '600', '700'] });
const inter = Inter({ subsets: ['latin'], variable: '--font-inter' });
const mono = JetBrains_Mono({ subsets: ['latin'], variable: '--font-jetbrains', weight: ['400', '500', '600'] });

export const metadata: Metadata = {
  title: 'Modpool: pool money, get mods built',
  description: 'All-or-nothing crowdfunding for game mods and in-game items. Every pledge is a Fiber hold invoice: locked, not spent. Goal reached, the creator is paid. Missed, everyone is refunded.',
};

export const viewport: Viewport = { themeColor: '#05070b' };

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className={`${space.variable} ${inter.variable} ${mono.variable}`}>
      <body className="min-h-dvh">{children}</body>
    </html>
  );
}
