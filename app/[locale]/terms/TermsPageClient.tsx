'use client';

/* eslint-disable react/no-unescaped-entities */
import { Flex, Heading, Link, List, Text } from '@chakra-ui/react';
import HeaderCard from '@components/Card/HeaderCard';
import MainLink from '@components/Utils/MainLink';

export function TermsPageClient() {
  return (
    <>
      <HeaderCard
        image={{
          src: 'https://images.neopets.com/caption/sm_caption_1252.gif',
          alt: 'xweetok agent thumbnail',
        }}
        color="#a5aa9f"
      >
        <Heading as="h1" size="lg">
          Terms of Use
        </Heading>
        <Text as="h2" fontSize={{ base: 'sm', md: 'md' }}>
          This page outlines the terms of use for itemdb, its features, and API.
          <br />
          Last updated: December 9, 2026
        </Text>
      </HeaderCard>
      <Flex
        flexFlow="column"
        gap={3}
        css={{ '& a': { color: '#cec2c2' }, b: { color: '#ffffff' } }}
      >
        <Flex flexFlow="column" gap={3} maxW="1000px">
          <Text>
            <b>In short:</b> don't cheat, don't make money from our data, credit us when you use it,
            and be nice to our servers.
          </Text>

          <Heading size="lg">Absolutely no cheating</Heading>
          <Text>
            <b>
              You may not use itemdb, its data or its API to cheat on Neopets, break Neopets rules
              or gain an unfair advantage over other players.
            </b>{' '}
            This includes creating or sharing tools that do so.
          </Text>
          <Text>
            For example, you may not use itemdb to automatically buy or sell items, or to highlight
            valuable items while restocking.
          </Text>

          <Heading size="lg">Using itemdb</Heading>
          <Text>
            itemdb is free for personal and other non-commercial use. You may not sell our data, or
            use it in a paid product or service. Running ads or accepting donations just to cover
            your fan project's costs is fine.
          </Text>
          <Text>
            <b>
              You may not use itemdb to price or sell Neopets items, Neopoints or accounts for real
              money
            </b>
            , even if your project is otherwise free.
          </Text>

          <Text>
            You must be at least 13 years old to create an itemdb account. If you believe a younger
            child has created one, let us know and we will delete it.
          </Text>

          <Heading size="lg">Using our API</Heading>
          <Text>
            Personal and fan projects are welcome, including showing our data on your own site with
            credit. Please cache results, respect the rate limits and follow the{' '}
            <Link href="https://docs.itemdb.com.br/#general-rules" target="_blank" rel="noreferrer">
              API rules
            </Link>
            .
          </Text>
          <Text>Without our permission, you may not:</Text>
          <List.Root as="ul" gap={2} listStyle="disc" ps={6}>
            <List.Item>
              use the API in scripts or extensions that add itemdb data to websites you don't run,
              other than Neopets;
            </List.Item>
            <List.Item>bypass the limits, or use the API to copy our entire database.</List.Item>
          </List.Root>
          <Text>If your project needs more data, contact us first.</Text>

          <Heading size="lg">Data license</Heading>
          <Text>
            Unless stated otherwise, data from our API, public data dumps and list exports is
            licensed under{' '}
            <Link
              href="https://creativecommons.org/licenses/by-nc-sa/4.0/"
              target="_blank"
              rel="noreferrer"
            >
              CC BY-NC-SA 4.0
            </Link>
            . This means you can use, share and adapt it, as long as you:
          </Text>
          <List.Root as="ul" gap={2} listStyle="disc" ps={6}>
            <List.Item>
              <Text>
                <b>Give credit:</b> mention itemdb, link to our site and to the license, and say if
                you changed the data.
              </Text>
            </List.Item>
            <List.Item>
              <Text>
                <b>Keep it non-commercial.</b>
              </Text>
            </List.Item>
            <List.Item>
              <Text>
                <b>Share alike:</b> if you share adapted data, use the same license.
              </Text>
            </List.Item>
          </List.Root>
          <Text>
            This license does not cover Neopets content or third-party data, such as NC values
            provided by Lebron. The itemdb source code is licensed separately under{' '}
            <Link
              href="https://www.gnu.org/licenses/agpl-3.0.html"
              target="_blank"
              rel="noreferrer"
            >
              AGPL-3.0
            </Link>
            .
          </Text>

          <Heading size="lg">Your content</Heading>
          <Text>
            You are responsible for what you post. Keep it appropriate for all ages. We may remove
            content that isn't.
          </Text>
          <Text>
            <b>Lists.</b> Your lists are yours. You allow us to store and display them on itemdb
            according to their privacy settings. We may also feature your public lists, with credit,
            in other Magnetismo Times projects. Anyone can view public lists, find them through
            search engines and export them under the data license above.
          </Text>
          <Text>
            <b>Restock sessions.</b> Your restock sessions are yours and are not treated as
            contributions. When you import them, you allow us to store and use them to create your
            stats and recaps. We may also combine them with other users' sessions to create
            anonymous community statistics. We don't publish your individual sessions or include
            them in our public data.
          </Text>
          <Text>
            <b>Contributions.</b> When you submit data to itemdb, such as item information, prices,
            trade reports or votes, you give us permanent permission to use, edit, publish and
            license it as part of our database. Contributions may stay on itemdb after you delete
            your account, without your name.
          </Text>
          <Text>
            <b>Official lists.</b> When your list becomes official, it becomes a community resource.
            You are credited as its curator and can keep its items up to date, but only the itemdb
            team can change its details or delete it. We may edit the list to keep it accurate, and
            it stays on itemdb if you delete your account.
          </Text>

          <Heading size="lg">Neopets content</Heading>
          <Text>
            itemdb is a fan site. Neopets images, names and other content belong to NeoPets, Inc.
            and are used with permission. We don't own them and can't give you permission to use
            them. itemdb is not owned or operated by NeoPets, Inc.
          </Text>

          <Heading size="lg">No guarantees</Heading>
          <Text>
            We do our best to keep itemdb accurate, but data may be wrong, incomplete or out of
            date. Prices are estimates, not guarantees. You use itemdb at your own risk, and we are
            not responsible for any losses resulting from its use.
          </Text>

          <Heading size="lg">Breaking these rules</Heading>
          <Text>
            If you break these terms or harm itemdb or its community, we may limit or block your
            access, revoke your API keys or ban your account.
          </Text>

          <Heading size="lg">Changes and contact</Heading>
          <Text>
            We may update these terms. The date at the top shows the latest version. Questions?{' '}
            <Link asChild>
              <MainLink href="/feedback">Send us feedback</MainLink>
            </Link>
            . See also our{' '}
            <Link asChild>
              <MainLink href="/privacy">Privacy Policy</MainLink>
            </Link>
            .
          </Text>
        </Flex>
      </Flex>
    </>
  );
}
