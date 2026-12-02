import MarkdownLib from 'react-markdown';
import { IconLink } from './IconLink';

type MarkdownProps = {
  // components?: any
  children: string;
  skipParagraph?: boolean;
  allowedElements?: string[];
};

export default function Markdown(props: MarkdownProps) {
  const skipParagraph = props.skipParagraph;
  return (
    <MarkdownLib
      urlTransform={(url) => decodeURI(url)}
      allowedElements={[
        'a',
        'b',
        'i',
        'p',
        'span',
        's',
        'br',
        'strong',
        'em',
        ...(props.allowedElements || []),
      ]}
      components={{
        p: (props) => {
          return !skipParagraph ? <p>{props.children}</p> : <>{props.children}</>;
        },
        a: (props) => {
          // IconLink opens absolute URLs in a new tab and internal paths as app links.
          if (checkURL(props.href ?? ''))
            return (
              <IconLink key={props.href} href={props.href} iconHeight={16} iconWidth={16}>
                {props.children}
              </IconLink>
            );
          return <>{props.children}</>;
        },
      }}
    >
      {props.children}
    </MarkdownLib>
  );
}

const checkURL = (url: string) => {
  // Internal paths (not protocol-relative `//host`).
  if (url.startsWith('/') && !url.startsWith('//')) return true;
  const allowedDomains = [
    'neopets.com',
    'itemdb.com.br',
    'magnetismotimes.com',
    'openneo.net',
    'neomerch.com',
  ];
  try {
    const urlObj = new URL(url);
    //check if the url is from domain (excluding subdomains)

    return allowedDomains.some((domain) => urlObj.hostname.endsWith(domain));
  } catch {
    return false;
  }
};
