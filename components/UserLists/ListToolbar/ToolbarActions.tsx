'use client';

import Color from 'color';
import { Button, Flex, Kbd } from '@chakra-ui/react';
import { useTranslations } from 'next-intl';
import type { UserList } from '@types';
import { useAuth } from '@utils/auth';
import { dynamicListCan } from '@utils/utils';
import { CreateLinkedListButton } from '@components/DynamicLists/CreateLinkedList';
import { SelectItemsCheckbox } from '@components/Input/SelectItemsCheckbox';

type ToolbarActionsProps = {
  list: UserList;
  canEdit: boolean;
  isOwner: boolean;
  isLoading: boolean;
  canSuggestItems: boolean;
  showGoalStep: boolean;
  onOpenInsert: () => void;
  onOpenSuggest: () => void;
};

/** What people can do with the list: add or suggest items, create a checklist. */
export function ToolbarActions({
  list,
  canEdit,
  isOwner,
  isLoading,
  canSuggestItems,
  showGoalStep,
  onOpenInsert,
  onOpenSuggest,
}: ToolbarActionsProps) {
  const t = useTranslations();
  const { user } = useAuth();

  return (
    <>
      {canEdit && dynamicListCan(list, 'add') && (
        <Button size="sm" onClick={onOpenInsert} loading={isLoading}>
          {t('Lists.add-items')}{' '}
          <Kbd ml={2} fontSize="xs" display={{ base: 'none', md: 'inline' }}>
            A
          </Kbd>
        </Button>
      )}
      {canSuggestItems && (
        <Button
          size="sm"
          onClick={onOpenSuggest}
          loading={isLoading}
          variant="ghost"
          colorPalette="red"
          data-umami-event="suggest-missing-item"
          data-umami-event-auth={user ? 'logged-in' : 'logged-out'}
        >
          {t('Lists.suggest-missing-item')}
        </Button>
      )}
      {(isOwner || list.official || list.canBeLinked) && (
        <CreateLinkedListButton list={list} isLoading={isLoading} showGoalStep={showGoalStep} />
      )}
    </>
  );
}

/** Takes the place of the actions in edit mode. */
export function ToolbarSelectAll({
  itemSelect,
  allChecked,
  color,
  onSelect,
}: {
  itemSelect: number[];
  allChecked: boolean;
  color?: string | null;
  onSelect: (checkAll: boolean) => void;
}) {
  const handleSelect = (checkAll: boolean) => {
    window.umami?.track('list-select-all', { label: checkAll ? 'on' : 'off' });
    onSelect(checkAll);
  };

  return (
    <Flex
      align="center"
      h="36px"
      px={2.5}
      bg={Color(color || '#4A5568')
        .alpha(0.35)
        .rgb()
        .string()}
      borderRadius="md"
    >
      <SelectItemsCheckbox checked={itemSelect} allChecked={allChecked} onClick={handleSelect} />
    </Flex>
  );
}
