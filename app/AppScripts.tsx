import Script from 'next/script';
import { UMAMI_BEFORE_SEND_SCRIPT } from '@utils/umamiBeforeSend';

export function AppScripts() {
  const umamiUrl = process.env.NEXT_PUBLIC_UMAMI_URL_2;
  const umamiId = process.env.NEXT_PUBLIC_UMAMI_ID_2;

  if (!umamiUrl || !umamiId) return null;

  return (
    <>
      {/* Must exist before Umami runs (lazyOnload). */}
      <Script id="pathOverwriter" strategy="afterInteractive">
        {UMAMI_BEFORE_SEND_SCRIPT}
      </Script>
      <Script
        src={`${umamiUrl}/plutonita.js`}
        data-website-id={umamiId}
        data-host-url={umamiUrl}
        data-before-send="beforeSendHandler"
        data-domains="itemdb.com.br"
        strategy="lazyOnload"
      />
    </>
  );
}
