'use client';

import type { ReactNode } from 'react';
import { HStack, IconButton, Switch, Text } from '@chakra-ui/react';
import { useTranslations } from 'next-intl';
import { BiHelpCircle } from 'react-icons/bi';
import type { ListQtyCount } from '@app/[locale]/lists/[username]/[list_id]/listPageStateHelpers';
import A11yTooltip from '@components/Utils/Tooltip';

export function ToolbarItemCount({
  qtyCount,
  onlyHidden,
  children,
}: {
  qtyCount: ListQtyCount;
  onlyHidden: boolean;
  children?: ReactNode;
}) {
  const t = useTranslations();

  return (
    <HStack gap={1}>
      <Text as="div" color="gray.300" fontSize="xs" whiteSpace="nowrap">
        {t('Lists.itemcount-items', {
          itemCount: onlyHidden ? qtyCount.totalQty : qtyCount.visibleQty,
        })}
      </Text>
      <A11yTooltip
        position="right"
        label={t.rich('Lists.itemcount-info-tooltip', {
          br: () => <br />,
          unique: qtyCount.visible,
          hidden: qtyCount.hidden,
          total: qtyCount.totalQty,
        })}
      >
        <IconButton aria-label="Item Count Info" size="2xs" variant="ghost">
          <BiHelpCircle />
        </IconButton>
      </A11yTooltip>
      {children}
    </HStack>
  );
}

export function ToolbarEditSwitch({
  isEdit,
  disabled,
  onToggle,
}: {
  isEdit: boolean;
  disabled: boolean;
  onToggle: () => void;
}) {
  const t = useTranslations();

  return (
    <Switch.Root
      size="sm"
      colorPalette="blue"
      checked={isEdit}
      onCheckedChange={({ checked }) => {
        window.umami?.track('list-edit-mode', { label: checked ? 'on' : 'off' });
        onToggle();
      }}
      display="flex"
      alignItems="center"
      disabled={disabled}
    >
      <Switch.HiddenInput />
      <Switch.Label mb="0" color="gray.300" fontSize="xs" whiteSpace="nowrap">
        {t('General.edit-mode')}
      </Switch.Label>
      <Switch.Control>
        <Switch.Thumb />
      </Switch.Control>
    </Switch.Root>
  );
}
