'use client';

import type { ReactNode } from 'react';
import { Button, Icon, Popover, Portal, Separator, Switch, Text, VStack } from '@chakra-ui/react';
import { useTranslations } from 'next-intl';
import type { IconType } from 'react-icons';
import { LuEyeOff, LuLayers, LuPencil, LuSlidersHorizontal } from 'react-icons/lu';
import type { UserList } from '@types';
import type { ListViewFilters } from '@app/[locale]/lists/[username]/[list_id]/useListViewFilters';
import { isChecklist } from '@utils/list/dynamicListLabels';
import type { ListToolbarAccent } from './toolbarAccent';
import { ToolbarMenuButton } from './ToolbarMenuButton';

type ToolbarViewMenuProps = {
  list: UserList;
  canEdit: boolean;
  isEdit: boolean;
  isLoading: boolean;
  hiddenCount: number;
  onlyHidden: boolean;
  onToggleOnlyHidden: () => void;
  contextView: ListViewFilters['contextView'];
  accent: ListToolbarAccent;
};

/** Display options: only hidden/collected items and everything about contexts. */
export function ToolbarViewMenu({
  list,
  canEdit,
  isEdit,
  isLoading,
  hiddenCount,
  onlyHidden,
  onToggleOnlyHidden,
  contextView,
  accent,
}: ToolbarViewMenuProps) {
  const t = useTranslations();
  const { contexts, canManage, filterable, hasGroups, isGrouped } = contextView;

  const canToggleOnlyHidden = canEdit && (hiddenCount > 0 || onlyHidden);
  const canGroup = !isEdit && hasGroups;
  // The filter bar already lists the contexts with a badge
  const showContextsButton =
    contexts.length > 0 && (!contextView.showFilterBar || filterable.length < contexts.length);

  if (!canToggleOnlyHidden && !canGroup && !canManage && !showContextsButton) return null;

  // Grouping doesn't count as a change when it is the list's default
  const activeCount =
    (canToggleOnlyHidden && onlyHidden ? 1 : 0) +
    (canGroup && isGrouped && !list.groupByContext ? 1 : 0);

  return (
    <Popover.Root
      positioning={{ placement: 'bottom-end' }}
      onOpenChange={({ open }) => {
        if (!open) return;
        window.umami?.track('list-view-menu-open', { hasContexts: contexts.length > 0, canEdit });
      }}
    >
      <Popover.Trigger asChild>
        <ToolbarMenuButton
          accent={accent}
          icon={<Icon as={LuSlidersHorizontal} boxSize={3.5} />}
          label={t('Lists.toolbar-view')}
          labelFrom="xl"
          isActive={activeCount > 0}
          activeCount={activeCount}
          title={t('Lists.toolbar-view')}
          aria-label={t('Lists.toolbar-view')}
        />
      </Popover.Trigger>
      <Portal>
        <Popover.Positioner>
          <Popover.Content bg="gray.800" borderColor="whiteAlpha.200" w="245px">
            <Popover.Body p={3}>
              <VStack align="stretch" gap={2.5}>
                <Text fontSize="2xs" fontWeight="bold" textTransform="uppercase" color="gray.400">
                  {t('Lists.toolbar-view-options')}
                </Text>

                {canToggleOnlyHidden && (
                  <ViewSwitch
                    icon={LuEyeOff}
                    checked={onlyHidden}
                    disabled={isLoading}
                    onChange={(checked) => {
                      // A data attribute here counts twice: the label click also clicks its input
                      window.umami?.track('list-only-hidden', { label: checked ? 'on' : 'off' });
                      onToggleOnlyHidden();
                    }}
                  >
                    {t(isChecklist(list) ? 'Lists.only-collected' : 'Lists.only-hidden')}
                  </ViewSwitch>
                )}

                {canGroup && (
                  <ViewSwitch
                    icon={LuLayers}
                    checked={isGrouped}
                    onChange={contextView.toggleGroups}
                  >
                    {t('Lists.contexts-group-by')}
                  </ViewSwitch>
                )}

                {(showContextsButton || canManage) && (canToggleOnlyHidden || canGroup) && (
                  <Separator borderColor="whiteAlpha.200" />
                )}
                {showContextsButton && (
                  <Button
                    size="xs"
                    variant="ghost"
                    justifyContent="flex-start"
                    color="gray.200"
                    onClick={() => contextView.openModal(null, 'button')}
                  >
                    <Icon as={LuLayers} boxSize={3} />{' '}
                    {t('Lists.contexts-button', { count: contexts.length })}
                  </Button>
                )}
                {canManage && (
                  <Button
                    size="xs"
                    variant="ghost"
                    justifyContent="flex-start"
                    color="gray.300"
                    loading={isLoading}
                    onClick={contextView.openEditor}
                  >
                    <Icon as={LuPencil} boxSize={3} /> {t('Lists.contexts-manage')}
                  </Button>
                )}
              </VStack>
            </Popover.Body>
          </Popover.Content>
        </Popover.Positioner>
      </Portal>
    </Popover.Root>
  );
}

function ViewSwitch({
  icon,
  checked,
  disabled,
  onChange,
  children,
}: {
  icon: IconType;
  checked: boolean;
  disabled?: boolean;
  onChange: (checked: boolean) => void;
  children: ReactNode;
}) {
  return (
    <Switch.Root
      size="sm"
      colorPalette="teal"
      checked={checked}
      disabled={disabled}
      onCheckedChange={(e) => onChange(e.checked)}
      display="flex"
      justifyContent="space-between"
      alignItems="center"
    >
      <Switch.HiddenInput />
      <Switch.Label fontSize="xs" color="gray.200" display="flex" alignItems="center" gap={1.5}>
        <Icon as={icon} boxSize={3} /> {children}
      </Switch.Label>
      <Switch.Control>
        <Switch.Thumb />
      </Switch.Control>
    </Switch.Root>
  );
}
