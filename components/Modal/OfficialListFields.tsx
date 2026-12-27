'use client';

import { useEffect, useState } from 'react';
import axios from 'axios';
import { Button, Field, Flex, Input, NativeSelect, Tag, Text } from '@chakra-ui/react';
import { useTranslations } from 'next-intl';
import { LuPlus } from 'react-icons/lu';
import { findSimilarLabel, OFFICIAL_LIST_CATEGORIES } from '@utils/list/officialTaxonomy';

type Classification = { officialCategory: string | null; officialTag: string[] };

const MAX_MATCHES = 6;

const isSame = (a: string, b: string) => a.toLowerCase() === b.toLowerCase();

/** Admin fields for what an official list is (category) and its labels. */
export function OfficialListFields({
  category,
  labels,
  onChange,
}: {
  category: string | null;
  labels: string[];
  onChange: (value: Classification) => void;
}) {
  const t = useTranslations();
  const [knownLabels, setKnownLabels] = useState<string[]>([]);

  useEffect(() => {
    axios
      .get<string[]>('/api/admin/official-labels')
      .then((res) => setKnownLabels(res.data))
      .catch(console.error);
  }, []);

  // A label equal to the category would only repeat it.
  const changeCategory = (value: string) =>
    onChange({
      officialCategory: value || null,
      officialTag: labels.filter((name) => !isSame(name, value)),
    });

  return (
    <>
      <Field.Root required>
        <Field.Label fontSize="sm" color="gray.200">
          {t('Lists.official-category')} <Field.RequiredIndicator />
        </Field.Label>
        <NativeSelect.Root size="sm" variant="subtle">
          <NativeSelect.Field
            name="officialCategory"
            value={category ?? ''}
            onChange={(e) => changeCategory(e.target.value)}
          >
            <option value="">{t('Lists.official-category-choose')}</option>
            {OFFICIAL_LIST_CATEGORIES.map((name) => (
              <option key={name} value={name}>
                {name}
              </option>
            ))}
          </NativeSelect.Field>
          <NativeSelect.Indicator />
        </NativeSelect.Root>
      </Field.Root>

      <LabelsField
        category={category}
        labels={labels}
        knownLabels={knownLabels}
        onChange={(officialTag) => onChange({ officialCategory: category, officialTag })}
      />
    </>
  );
}

function LabelsField({
  category,
  labels,
  knownLabels,
  onChange,
}: {
  category: string | null;
  labels: string[];
  knownLabels: string[];
  onChange: (labels: string[]) => void;
}) {
  const t = useTranslations();
  const [query, setQuery] = useState('');
  // Labels are stored comma-separated, so one can't have a comma.
  const wanted = query.replace(/[,\s]+/g, ' ').trim();

  const taken = category ? [category, ...labels] : labels;
  const available = knownLabels.filter((name) => !taken.some((other) => isSame(name, other)));
  const exact = available.find((name) => isSame(name, wanted));
  const matches = wanted
    ? available
        .filter((name) => name !== exact && name.toLowerCase().includes(wanted.toLowerCase()))
        .slice(0, MAX_MATCHES)
    : [];
  if (exact) matches.unshift(exact);

  const canCreate = !!wanted && !exact && !taken.some((name) => isSame(name, wanted));
  const similar = canCreate ? findSimilarLabel(wanted, available) : null;
  const showSimilar = !!similar && !matches.includes(similar);

  const add = (name: string) => {
    onChange([...labels, name]);
    setQuery('');
  };

  return (
    <Field.Root>
      <Field.Label fontSize="sm" color="gray.200">
        {t('Lists.official-labels')}
      </Field.Label>
      <Flex
        gap={1.5}
        align="center"
        flexWrap="wrap"
        w="full"
        minH="36px"
        px={2}
        py={1}
        bg="blackAlpha.300"
        borderWidth="1px"
        borderColor="whiteAlpha.150"
        borderRadius="l2"
        _focusWithin={{ borderColor: 'whiteAlpha.500' }}
      >
        {labels.map((name) => (
          <Tag.Root key={name} size="md" flexShrink={0}>
            <Tag.Label>{name}</Tag.Label>
            <Tag.EndElement>
              <Tag.CloseTrigger
                aria-label={t('Lists.official-labels-remove', { label: name })}
                onClick={() => onChange(labels.filter((other) => other !== name))}
              />
            </Tag.EndElement>
          </Tag.Root>
        ))}
        <Input
          variant="flushed"
          border="none"
          size="xs"
          flex="1"
          minW="140px"
          _focus={{ boxShadow: 'none' }}
          value={query}
          placeholder={t('Lists.official-labels-add')}
          onChange={(e) => setQuery(e.target.value)}
          onKeyDown={(e) => {
            if (e.key !== 'Enter') return;
            e.preventDefault();
            if (matches[0]) add(matches[0]);
          }}
        />
      </Flex>

      {(matches.length > 0 || canCreate) && (
        <Flex gap={1.5} flexWrap="wrap" align="center">
          {matches.map((name) => (
            <Button key={name} size="2xs" variant="subtle" onClick={() => add(name)}>
              <LuPlus /> {name}
            </Button>
          ))}
          {showSimilar && (
            <>
              <Text fontSize="xs" color="orange.300">
                {t('Lists.official-labels-similar')}
              </Text>
              <Button size="2xs" variant="subtle" onClick={() => add(similar)}>
                <LuPlus /> {similar}
              </Button>
            </>
          )}
          {canCreate && (
            <Button size="2xs" variant="outline" onClick={() => add(wanted)}>
              <LuPlus /> {t('Lists.official-labels-create', { label: wanted })}
            </Button>
          )}
        </Flex>
      )}
    </Field.Root>
  );
}
