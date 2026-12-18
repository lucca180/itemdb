'use client';

import { useEffect, useLayoutEffect } from 'react';
import { usePathname, useRouter } from 'next/navigation';
import { keyframes } from '@emotion/react';
import { ChevronDownIcon } from '@utils/theme/chakraIcons';
import { Box, Button, Icon, Menu, Portal, Text, Flex } from '@chakra-ui/react';
import { User } from '@types';
import { refreshSessionCookie, useAuth } from '@utils/auth';
import { getScriptStatus } from '@utils/scriptUtils';
import { useTranslations } from 'next-intl';
import MainLink from '@components/Utils/MainLink';
import { UmamiSessionData } from '@components/Utils/UmamiSessionData';
import { BsBoxArrowInRight, BsFillPersonFill } from 'react-icons/bs';
import { FaBackward } from 'react-icons/fa';

const headerDotPulse = keyframes`
  0%, 100% { transform: scale(1); opacity: 1; }
  50% { transform: scale(1.45); opacity: 0.45; }
`;

type AuthButtonProps = {
  initialUser?: User | null;
  /** Resolved on the server (LayoutAuthServer), which switches it at the teaser launch time. */
  headerTeaserHref: string | null;
};

export const AuthButton = (props: AuthButtonProps) => {
  const t = useTranslations();
  const { user: authUser, signout, authLoading, openLogin } = useAuth();
  const { initialUser, headerTeaserHref } = props;
  const user = authUser ?? initialUser;
  // Avoid SSR mismatch: LayoutAuthServer already resolved initialUser (User | null).
  const isResolving = authLoading && typeof initialUser === 'undefined';

  return (
    <>
      <UmamiSessionData loggedIn={isResolving ? undefined : !!user} />
      <Box
        display="flex"
        gap={{ base: 1, md: 3 }}
        alignItems="center"
        justifyContent="flex-end"
        maxW="30%"
        minW="15%"
      >
        {headerTeaserHref && (
          // Below lg there is no room next to the search bar: it becomes an icon on the corner of
          // the logo, positioned against the header and out of the flow so it never shrinks the
          // search bar. `left` follows the logo width (LayoutLogoContent) and the header padding.
          <Box
            position={{ base: 'absolute', lg: 'static' }}
            top={{ base: '12px', md: '4px' }}
            left={{ base: '40px', md: '182px' }}
            zIndex={1}
            flexShrink={0}
          >
            <MainLink
              prefetch={false}
              href={headerTeaserHref}
              aria-label="2026"
              trackEvent="header-teaser-button"
              style={{ textDecoration: 'none' }}
            >
              <Flex
                w={{ base: '24px', lg: '62px' }}
                h={{ base: '24px', lg: '40px' }}
                borderRadius={{ base: 'full', lg: 'md' }}
                align="center"
                justify="center"
                gap="6px"
                bg="#D2FF72"
                color="#0F1F18"
                border="1px solid #D2FF72"
                transition="background-color 0.15s ease, transform 0.1s ease"
                _hover={{
                  bg: '#DCFF8E',
                }}
                _active={{ transform: 'scale(0.96)' }}
              >
                <Icon as={FaBackward} boxSize="11px" display={{ base: 'block', lg: 'none' }} />
                <Box
                  display={{ base: 'none', lg: 'block' }}
                  w="6px"
                  h="6px"
                  borderRadius="50%"
                  flexShrink={0}
                  bg="#0F1F18"
                  animation={`${headerDotPulse} 2s ease-in-out infinite`}
                  _motionReduce={{ animation: 'none' }}
                />
                <Text
                  display={{ base: 'none', lg: 'block' }}
                  fontSize="12px"
                  fontWeight={800}
                  fontVariantNumeric="tabular-nums"
                  lineHeight={1}
                >
                  2026
                </Text>
              </Flex>
            </MainLink>
          </Box>
        )}
        {!user && (
          <Button
            variant="subtle"
            colorPalette="whiteAlpha"
            _hover={{ bg: 'gray.600' }}
            onClick={() => openLogin('header')}
            aria-label={t('Layout.login')}
            px={{ base: 0, md: 4 }}
            loading={isResolving}
          >
            <Icon as={BsBoxArrowInRight} boxSize="18px" mr={2} verticalAlign="text-top" />
            <Box as="span" display={{ base: 'none', md: 'inline' }}>
              {t('Layout.login')}
            </Box>
          </Button>
        )}
        {user && (
          <Menu.Root>
            <Menu.Trigger asChild gap={0}>
              <Button
                cursor="pointer"
                variant="subtle"
                colorPalette="whiteAlpha"
                aria-label={t('Layout.hi-user', { name: user.username ?? '' })}
                px={{ base: 1, md: 4 }}
                textAlign="center"
                data-umami-event="profile-menu-button"
              >
                <Box
                  as="span"
                  display={{ base: 'none', md: 'block' }}
                  whiteSpace="nowrap"
                  overflow="hidden"
                  textOverflow="ellipsis"
                  maxWidth="150px"
                >
                  {t('Layout.hi-user', { name: user.username ?? '' })}
                </Box>
                <Icon
                  as={BsFillPersonFill}
                  display={{ base: 'inherit', md: 'none' }}
                  boxSize="18px"
                />
                <ChevronDownIcon />
              </Button>
            </Menu.Trigger>
            <Portal>
              <Menu.Positioner>
                <Menu.Content>
                  <Menu.ItemGroup>
                    <Menu.ItemGroupLabel color="whiteAlpha.600">
                      {t('Layout.hello-user', { name: user.username ?? '' })}
                    </Menu.ItemGroupLabel>
                    <Menu.Item
                      value="my-lists"
                      asChild
                      _hover={{ bg: 'blackAlpha.400' }}
                      cursor="pointer"
                    >
                      <MainLink prefetch={false} href={`/lists/${user.username}`}>
                        {t('Layout.my-lists')}
                      </MainLink>
                    </Menu.Item>
                    <Menu.Item
                      value="contribute"
                      asChild
                      _hover={{ bg: 'blackAlpha.400' }}
                      cursor="pointer"
                    >
                      <MainLink prefetch={false} href="/contribute">
                        {t('Layout.how-to-contribute')}
                      </MainLink>
                    </Menu.Item>
                  </Menu.ItemGroup>
                  <Box display={{ base: 'none', md: 'block' }}>
                    <ScriptStatus />
                  </Box>
                  <Menu.Separator />
                  <Menu.Item
                    value="logout"
                    onClick={signout}
                    _hover={{ bg: 'blackAlpha.400' }}
                    cursor="pointer"
                  >
                    {t('Layout.logout')}
                  </Menu.Item>
                </Menu.Content>
              </Menu.Positioner>
            </Portal>
          </Menu.Root>
        )}
      </Box>
    </>
  );
};

const ScriptStatus = () => {
  const scriptStatus = getScriptStatus();
  const t = useTranslations();

  if (!scriptStatus) return null;

  return (
    <>
      <Menu.Separator />
      <Text px={2} pb={3} fontSize={'sm'} color="white">
        {t('Layout.script-info')}
      </Text>
      {Object.values(scriptStatus).map((script) => {
        if (script.status === 'notFound' && script.name !== 'Item Data Extractor') return null;
        return (
          <Flex
            key={script.name}
            alignItems="center"
            gap={2}
            fontSize="xs"
            color="whiteAlpha.700"
            px={3}
            pb={2}
          >
            <Text>
              {script.name} {script.version ? `- ${script.version}` : ''}
            </Text>
            {script.status === 'outdated' && (
              <Button asChild size={'xs'} variant={'outline'} colorPalette="orange">
                <a href={script.link} target="_blank" rel="noreferrer">
                  {t('Layout.update-available')}
                </a>
              </Button>
            )}
            {script.status === 'notFound' && (
              <Button asChild size={'xs'} variant={'outline'} colorPalette="green">
                <a href={script.link} target="_blank" rel="noreferrer">
                  {t('Restock.install-now')}
                </a>
              </Button>
            )}
          </Flex>
        );
      })}
      <Menu.Item
        value="troubleshooting"
        asChild
        fontSize={'sm'}
        _hover={{ bg: 'blackAlpha.400' }}
        cursor="pointer"
      >
        <MainLink prefetch={false} href="/tools/troubleshooting">
          {t('Layout.troubleshooting')}
        </MainLink>
      </Menu.Item>
    </>
  );
};

type LayoutAuthProps = {
  initialUser?: User | null;
  /** The SSR session cookie is near expiry (or outdated) and must be re-issued. */
  needsSessionRefresh?: boolean;
  headerTeaserHref: string | null;
};

export function LayoutAuth({
  initialUser,
  needsSessionRefresh,
  headerTeaserHref,
}: LayoutAuthProps) {
  const router = useRouter();
  const pathname = usePathname() ?? '/';
  const { user, hydrateFromSSR } = useAuth();
  const resolvedUser = user ?? initialUser;

  // Apply the SSR user before effects that read it from useAuth().
  useLayoutEffect(() => {
    if (typeof initialUser !== 'undefined') {
      hydrateFromSSR(initialUser);
    }
  }, [hydrateFromSSR, initialUser]);

  useEffect(() => {
    if (needsSessionRefresh) void refreshSessionCookie();
  }, [needsSessionRefresh]);

  useEffect(() => {
    if (!resolvedUser) {
      return;
    }

    if (!resolvedUser.username && !['/', '/login'].includes(pathname)) {
      router.push('/login');
    }
  }, [pathname, router, resolvedUser]);

  return <AuthButton initialUser={initialUser} headerTeaserHref={headerTeaserHref} />;
}
