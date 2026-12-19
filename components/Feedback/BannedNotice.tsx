'use client';

import { Alert, Button, Text, useDisclosure } from '@chakra-ui/react';
import type { FeedbackModalProps } from '@components/Modal/FeedbackModal';
import { trackEventWhenReady } from '@utils/umami';
import { useTranslations } from 'next-intl';
import dynamic from 'next/dynamic';
import { useEffect } from 'react';

const FeedbackModal = dynamic<FeedbackModalProps>(() => import('@components/Modal/FeedbackModal'));

export type BanReason = 'low-xp' | 'account';

type BannedNoticeProps = {
  reason: BanReason;
};

/** Shown in place of the voting / trade pricing tools. The contact form still works when banned. */
export const BannedNotice = ({ reason }: BannedNoticeProps) => {
  const t = useTranslations();
  const { open: isOpen, onOpen, onClose } = useDisclosure();

  useEffect(() => trackEventWhenReady('feedback-banned-view', { reason }), [reason]);

  return (
    <>
      {isOpen && <FeedbackModal isOpen={isOpen} onClose={onClose} />}
      <Alert.Root
        status="warning"
        variant="surface"
        borderRadius="md"
        padding={4}
        mt={8}
        mx="auto"
        maxW="700px"
      >
        <Alert.Indicator />
        <Alert.Content>
          <Alert.Title fontSize="md">{t('Feedback.banned-title')}</Alert.Title>
          <Alert.Description fontSize="sm">
            <Text>
              {reason === 'low-xp'
                ? t('Feedback.banned-low-xp-desc')
                : t('Feedback.banned-account-desc')}
            </Text>
            <Text mt={2}>{t('Feedback.banned-contact')}</Text>
            <Button
              mt={3}
              size="sm"
              onClick={onOpen}
              data-umami-event="feedback-banned-contact"
              data-umami-event-reason={reason}
            >
              {t('Feedback.banned-contact-button')}
            </Button>
          </Alert.Description>
        </Alert.Content>
      </Alert.Root>
    </>
  );
};
