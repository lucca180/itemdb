'use client';

import type { ComponentProps, ReactNode } from 'react';
import { Badge, Button, Text } from '@chakra-ui/react';
import type { ListToolbarAccent } from './toolbarAccent';

type ToolbarMenuButtonProps = ComponentProps<typeof Button> & {
  accent: ListToolbarAccent;
  icon: ReactNode;
  label: string;
  /** Smallest breakpoint with room for the label next to the icon */
  labelFrom: 'lg' | 'xl';
  isActive: boolean;
  activeCount: number;
};

/** Filters and View buttons: list-colored while active. Extra props come from `Popover.Trigger`. */
export function ToolbarMenuButton({
  accent,
  icon,
  label,
  labelFrom,
  isActive,
  activeCount,
  children,
  ...buttonProps
}: ToolbarMenuButtonProps) {
  return (
    <Button
      size="sm"
      px={{ base: 2, [labelFrom]: 3 }}
      variant="outline"
      colorPalette="gray"
      borderColor={isActive ? accent.subtleBorder : 'whiteAlpha.200'}
      bg={isActive ? accent.subtleBg : 'whiteAlpha.50'}
      color={isActive ? accent.subtleText : undefined}
      _hover={{ bg: isActive ? accent.subtleHoverBg : 'whiteAlpha.200' }}
      {...buttonProps}
    >
      {icon}
      <Text as="span" display={{ base: 'none', [labelFrom]: 'inline' }}>
        {label}
      </Text>
      <ToolbarCountBadge accent={accent} count={activeCount} />
      {children}
    </Button>
  );
}

export function ToolbarCountBadge({
  accent,
  count,
  ml,
}: {
  accent: ListToolbarAccent;
  count: number;
  ml?: 'auto';
}) {
  if (count <= 0) return null;

  return (
    <Badge
      size="xs"
      variant="solid"
      ml={ml}
      bg={accent.subtleBadgeBg}
      color={accent.subtleBadgeText}
    >
      {count}
    </Badge>
  );
}
