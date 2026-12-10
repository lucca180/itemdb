'use client';

/* eslint-disable react/no-unescaped-entities */
import { Flex, Heading, Link, List, Text } from '@chakra-ui/react';
import HeaderCard from '@components/Card/HeaderCard';
import MainLink from '@components/Utils/MainLink';

export function PrivacyPageClient() {
  return (
    <>
      <HeaderCard
        image={{
          src: 'https://images.neopets.com/nt/ntimages/441_xweetok_agent.gif',
          alt: 'xweetok agent thumbnail',
        }}
        color="#7AB92A"
      >
        <Heading as="h1" size="lg">
          Privacy Policy
        </Heading>
        <Text as="h2" fontSize={{ base: 'sm', md: 'md' }}>
          What we collect, why we need it, and what you can do about it.
          <br />
          Last updated: December 9, 2026
        </Text>
      </HeaderCard>
      <Flex
        flexFlow="column"
        gap={3}
        css={{ '& a': { color: '#7AB92A' }, b: { color: '#7AB92A' } }}
      >
        <Flex flexFlow="column" gap={3} maxW="1000px">
          <Text>
            <b>In short:</b> we only collect what we need to run itemdb. We don't sell your data or
            use it for advertising, and you can delete your account at any time.
          </Text>

          <Heading size="lg">What we collect</Heading>
          <List.Root as="ul" gap={2} listStyle="disc" ps={6}>
            <List.Item>
              <Text>
                <b>Your account:</b> your email, itemdb username, Neopets username and profile
                details. We use your email to log you in and reply to you.
              </Text>
            </List.Item>
            <List.Item>
              <Text>
                <b>What you send us:</b> lists, feedback, votes, suggestions and trade reports.
                Feedback also includes the page you were on, your browser and your script versions,
                so we can investigate problems.
              </Text>
            </List.Item>
            <List.Item>
              <Text>
                <b>Your IP address:</b> we store it with your account, API keys and the data you
                submit, to prevent abuse.
              </Text>
            </List.Item>
            <List.Item>
              <Text>
                <b>How the site is used:</b> pages visited, clicks, device type and approximate
                location. These statistics are not linked to your account.
              </Text>
            </List.Item>
          </List.Root>
          <Text>
            <b>Cookies and local storage</b> keep you logged in, remember your preferences and help
            us block bots. We don't use advertising cookies.
          </Text>
          <Text>
            You must be at least 13 years old to create an itemdb account. If you believe a younger
            child has created one, let us know and we will delete it.
          </Text>

          <Heading size="lg">What others can see</Heading>
          <Text>
            Your username, Neopets username, profile, achievements and the last day you used itemdb
            may be visible to everyone. This helps users find active people to trade with.
          </Text>
          <Text>
            Public lists are visible to everyone, unlisted lists to anyone with the link, and
            private lists are not shown to other users. You can change this or delete your lists at
            any time, except for official lists, which only our team can change or delete.
          </Text>

          <Heading size="lg">Our scripts</Heading>
          <Text>
            <b>Item Data Extractor.</b> It sends us item data from the Neopets pages you visit, and
            that data becomes public. We store your IP address with it, but never publish it. When a
            page shows another player's username, we only receive its first three letters and a code
            that lets us recognize listings from the same player.
          </Text>
          <Text>
            <b>Restock Tracker.</b> It saves your restock sessions on your device: the shops you
            visit, when you refresh, the items you see, click and buy, and the prices you pay.
            Nothing is sent to itemdb until you choose to import it.
          </Text>
          <Text>
            Imported sessions are linked to your account and are not shown to other users. Only the
            number of sessions you imported appears on your public profile. If an import fails, its
            data may be sent to Sentry to help us fix the error. Your sessions are deleted when you
            delete your account, or you can ask us to delete them at any time.
          </Text>

          <Heading size="lg">Services we use</Heading>
          <List.Root as="ul" gap={2} listStyle="disc" ps={6}>
            <List.Item>
              <Text>
                <b>Cloudflare:</b> protects and speeds up the site, blocks bots and stores files.
              </Text>
            </List.Item>
            <List.Item>
              <Text>
                <b>Sentry:</b> tells us about errors and slow pages. It may receive your IP address,
                browser and details of the failed request.
              </Text>
            </List.Item>
            <List.Item>
              <Text>
                <b>Umami:</b> usage statistics, hosted by us.
              </Text>
            </List.Item>
            <List.Item>
              <Text>
                <b>Resend:</b> sends our emails, including login links and the feedback you send us.
              </Text>
            </List.Item>
            <List.Item>
              <Text>
                <b>Discord:</b> sends private notifications to our team, which may include your
                itemdb username.
              </Text>
            </List.Item>
            <List.Item>
              <Text>
                <b>Lebron:</b> receives the NC trades you report, along with your Neopets username.
              </Text>
            </List.Item>
          </List.Root>
          <Text>Some images load directly from Neopets, which may receive your IP address.</Text>

          <Heading size="lg">Deleting your account</Heading>
          <Text>
            You can delete your account at any time, and this can't be undone. We delete your email,
            profile, API keys, restock sessions and lists, except official ones. Messages you sent
            to our team are removed from our database, but we may keep the emails and notifications
            we already received.
          </Text>
          <Text>
            Official lists, price suggestions, votes and trade reports stay on itemdb without your
            name, email or IP address. Copies may remain in our backups until they are replaced.
            Reports already sent to Lebron are kept by them.
          </Text>

          <Heading size="lg">Questions and changes</Heading>
          <Text>
            Questions about your data, or want something corrected or deleted?{' '}
            <Link asChild>
              <MainLink href="/feedback">Send us feedback</MainLink>
            </Link>
            . We may update this policy, and the date at the top shows the latest version. See also
            our{' '}
            <Link asChild>
              <MainLink href="/terms">Terms of Use</MainLink>
            </Link>
            .
          </Text>
        </Flex>
      </Flex>
    </>
  );
}
