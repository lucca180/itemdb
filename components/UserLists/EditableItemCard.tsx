import React, { memo, useEffect, useState } from 'react';
import ItemCardV2 from '@components/Items/v2/ItemCardV2';
import type { ItemV2For, ListItemInfo, UserList } from '@types';
import { VStack, Box } from '@chakra-ui/react';
import dynamic from 'next/dynamic';
import { dynamicListCan } from '@utils/utils';

const EditableFields = dynamic(() => import('./EditableFields'), { ssr: false });

export type EditableItemCardProps = {
  id: number;
  item: ItemV2For<'card'>;
  isTrading?: boolean;
  itemInfo?: ListItemInfo;
  editMode?: boolean;
  showHidden?: boolean;
  selected?: boolean;
  sortType?: string;
  list?: UserList;
  onChange?: (
    id: number,
    value: number | string | null,
    field:
      'amount' | 'capValue' | 'isHighlight' | 'isHidden' | 'order' | 'seriesStart' | 'seriesEnd'
  ) => void;
  onClick?: (id: number, force?: boolean) => void;
  /** Gets the row id, so every card can share one callback */
  onListAction?: (id: number, action: 'move' | 'delete') => void;
  innerRef?: any;
  style?: React.CSSProperties;
  attributes?: any;
  listeners?: any;
};

/** Memoized: a search or an edit re-renders the grid, but only the cards that changed. */
export const EditableItemCard = memo(function EditableItemCard(props: EditableItemCardProps) {
  const { id, item, editMode, isTrading, selected, sortType, list, showHidden } = props;
  const { onChange, onClick, onListAction, innerRef, style, attributes, listeners } = props;
  const [itemInfo, setItemInfo] = useState<ListItemInfo | undefined>(props.itemInfo);
  const [shouldSelect, setSelected] = useState<boolean>(selected ?? false);

  useEffect(() => {
    setItemInfo(props.itemInfo);
  }, [props.itemInfo]);

  const isSelected = editMode && (selected ?? shouldSelect ?? false);

  const handleItemInfoChange = (
    value: number | string | null,
    field:
      'amount' | 'capValue' | 'isHighlight' | 'isHidden' | 'order' | 'seriesStart' | 'seriesEnd'
  ) => {
    if (!itemInfo) return;
    const newInfo = { ...itemInfo } as any;

    if (['seriesStart', 'seriesEnd'].includes(field)) {
      newInfo[field] = value as string | null;
    } else {
      if (field === 'isHighlight' || field === 'isHidden') newInfo[field] = !!value;
      else newInfo[field] = value as number;
    }
    setItemInfo(newInfo);
    onChange?.(id, value, field);
  };

  const handleClick = (force = false) => {
    if (!editMode && !force) return;

    setSelected(!isSelected);
    onClick?.(id, force);
  };

  const handleCardClick = (event: React.MouseEvent<HTMLElement>) => {
    // clicks in the card's context menu also bubble here, through its portal
    if (!event.currentTarget.contains(event.target as Node)) return;

    handleClick();
  };

  const handleListAction = (_item: ItemV2For<'card'>, action: 'move' | 'delete') =>
    onListAction?.(id, action);

  if (!editMode && !showHidden && itemInfo?.isHidden) return null;

  return (
    <VStack
      ref={innerRef}
      style={style}
      {...attributes}
      {...listeners}
      mb={3}
      opacity={editMode && itemInfo?.isHidden ? 0.5 : 1}
    >
      <Box onClick={handleCardClick} style={{ height: '100%' }}>
        <ItemCardV2
          uniqueID="editable-item-card"
          item={item}
          sortType={sortType}
          disableLink={editMode}
          onSelect={() => handleClick(true)}
          onListAction={
            onListAction && dynamicListCan(list, 'remove') ? handleListAction : undefined
          }
          selected={isSelected}
          disablePrefetch
          capValue={isTrading ? (itemInfo?.capValue ?? undefined) : undefined}
          quantity={itemInfo?.amount ?? undefined}
        />
      </Box>
      {editMode && (
        <>
          <EditableFields
            id={id}
            item={item}
            list={list}
            isTrading={isTrading}
            handleItemInfoChange={handleItemInfoChange}
            itemInfo={itemInfo}
          />
        </>
      )}
    </VStack>
  );
});
