import Script from 'next/script';
import { UMAMI_BEFORE_SEND_SCRIPT } from '@utils/umamiBeforeSend';

export function AppScripts() {
  return (
    <>
      {/* Must exist before Umami runs (lazyOnload). */}
      <Script id="pathOverwriter" strategy="afterInteractive">
        {UMAMI_BEFORE_SEND_SCRIPT}
      </Script>
      <Script
        src={process.env.NEXT_PUBLIC_UMAMI_URL_2 + '/plutonita.js'}
        data-website-id={process.env.NEXT_PUBLIC_UMAMI_ID_2}
        data-host-url={process.env.NEXT_PUBLIC_UMAMI_URL_2}
        data-before-send="beforeSendHandler"
        data-domains="itemdb.com.br"
        strategy="lazyOnload"
      />
    </>
  );
}
