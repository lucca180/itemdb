'use client';

import type { ReactNode } from 'react';
import { Box, Center, Spinner } from '@chakra-ui/react';

export type AppServerLayoutSkeletonProps = {
  children?: ReactNode;
};

/** Content-only Suspense fallback — chrome lives in the locale layout. */
export default function AppServerLayoutSkeleton({ children }: AppServerLayoutSkeletonProps) {
  if (children) {
    return <>{children}</>;
  }

  return (
    <Box aria-hidden="true" py={6} h="100vh">
      <Center>
        <Spinner size="lg" />
      </Center>
    </Box>
  );
}
