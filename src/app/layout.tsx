import type { Metadata, Viewport } from 'next';
import { Inter, JetBrains_Mono } from 'next/font/google';
import './globals.css';
import { AppShell } from '@/components/AppShell';
import { ServiceWorkerRegistrar } from '@/components/ServiceWorkerRegistrar';
import { TrackProvider } from '@/components/TrackContext';

const inter = Inter({
  subsets: ['latin'],
  variable: '--font-inter',
  display: 'swap',
});

const jetbrainsMono = JetBrains_Mono({
  subsets: ['latin'],
  variable: '--font-mono',
  display: 'swap',
});

export const viewport: Viewport = {
  width: 'device-width',
  initialScale: 1,
  maximumScale: 5,
  viewportFit: 'cover',
  themeColor: '#ffffff',
};

export const metadata: Metadata = {
  title: 'Cortex Studio — Plataforma Universal de Estudos & Segundo Cérebro',
  description:
    'Plataforma de estudos multi-trilhas para certificações, concursos e tecnologias com Obsidian (Segundo Cérebro) e agentes LangChain + LangGraph.',
  appleWebApp: {
    capable: true,
    statusBarStyle: 'default',
    title: 'Cortex Studio',
  },
  icons: {
    icon: '/icons/icon-192.png',
    apple: '/icons/icon-192.png',
  },
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="pt-BR" className={`${inter.variable} ${jetbrainsMono.variable}`}>
      <body className="font-sans bg-zinc-50 text-zinc-950 antialiased selection:bg-indigo-100 selection:text-indigo-900">
        <ServiceWorkerRegistrar />
        <TrackProvider>
          <AppShell>{children}</AppShell>
        </TrackProvider>
      </body>
    </html>
  );
}
