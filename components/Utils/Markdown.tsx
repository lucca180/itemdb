import MarkdownLib from 'react-markdown';
import { decodeMarkdownUrl, isAllowedMarkdownUrl } from '@utils/markdownUrl';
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
      urlTransform={decodeMarkdownUrl}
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
          if (isAllowedMarkdownUrl(props.href ?? ''))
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
