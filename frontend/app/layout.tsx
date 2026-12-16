
import './okestre-canvas-base.css';
import OkestreRouteRecovery from './okestre-route-recovery';
import "@/app/globals.css";
import { Providers } from "@/app/providers";
import "./style.css";
export const metadata = {
  title: '',
  description: ''
};
const siteConfig: Record<string, string> = {
  language: 'en',
  theme: 'light',
  customHead: '',
  customBody: ''
};
export default function RootLayout({
  children
}: {
  children: React.ReactNode;
}) {
  return <html lang="en" suppressHydrationWarning>
      <body><OkestreRouteRecovery />
        {siteConfig.customHead ? <div data-custom-code="head" suppressHydrationWarning dangerouslySetInnerHTML={{
        __html: siteConfig.customHead
      }} className="rv-style-i1w7qe" /> : null}
        <Providers>{children}</Providers>
        {siteConfig.customBody ? <div data-custom-code="body" suppressHydrationWarning dangerouslySetInnerHTML={{
        __html: siteConfig.customBody
      }} className="rv-style-i1w7qe" /> : null}
      </body>
    </html>;
}
