import type { ReactNode } from 'react';
import { Flex, Text } from '@chakra-ui/react';
import Image from 'next/image';
import { FaBackward } from 'react-icons/fa';
import { siteAlerts } from '@utils/siteAlert';
import type { SiteAlertConfig } from '@utils/siteAlert';
import { isLocalizableHref } from '@utils/locales';

const ALERT_ICONS = { backward: FaBackward };

/** Centers the text and the link button with each other; the button wraps whole on mobile. */
const BUTTON_ROW_PROPS = {
  display: 'flex',
  flexWrap: 'wrap',
  alignItems: 'center',
  columnGap: '6px',
  rowGap: '3px',
  py: '4px',
  lineHeight: 1.2,
};

export type SiteAlertProps = {
  alert?: SiteAlertConfig;
  children?: ReactNode;
  linkHref?: string;
};

export function SiteAlertBar({ alert, children, linkHref }: SiteAlertProps) {
  alert = alert || siteAlerts.default;
  const href = linkHref ?? alert.link;
  const isExternal = !isLocalizableHref(href);
  const Icon = alert.icon && ALERT_ICONS[alert.icon];

  return (
    <Flex bg={alert.bg}>
      <Flex
        w="full"
        maxW="8xl"
        marginX="auto"
        alignItems="center"
        gap={1}
        fontSize="xs"
        minH="30px"
        px={1}
      >
        {(alert.img || Icon) && (
          <a
            href={href}
            style={{ display: 'inline-flex' }}
            data-umami-event="site-alert-click"
            data-umami-event-label={alert.message}
            target={isExternal ? '_blank' : undefined}
            rel={isExternal ? 'noopener noreferrer' : undefined}
          >
            {alert.img ? (
              <Image
                src={alert.img.src}
                width={alert.img.w}
                height={alert.img.h}
                alt="alert icon"
              />
            ) : (
              Icon && (
                <Flex w="28px" h="28px" align="center" justify="center" color={alert.color}>
                  <Icon size={14} role="img" aria-label="alert icon" />
                </Flex>
              )
            )}
          </a>
        )}

        <Text as="p" color={alert.color} {...(alert.linkButton && BUTTON_ROW_PROPS)}>
          {children}
        </Text>
      </Flex>
    </Flex>
  );
}
