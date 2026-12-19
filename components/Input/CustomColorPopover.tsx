'use client';

import { Box, Button, HStack, Input, Popover, Portal, Stack, Text } from '@chakra-ui/react';
import { useEffect, useRef, useState } from 'react';
import { useTranslations } from 'next-intl';
import { LuPalette } from 'react-icons/lu';
import { LIST_CONTEXT_COLOR_PATTERN } from '@utils/list/listContexts';

const FALLBACK_HEX = '#4A5568';

type CustomColorPopoverProps = {
  value: string;
  isPreset: boolean;
  placeholder?: string;
  onCommit: (hex: string) => void;
};

/**
 * Custom color popover built with uncontrolled inputs + direct DOM ref preview while dragging.
 *
 * Why uncontrolled: React maps `<input type="color" onChange>` to the DOM `input` event (60+
 * events/sec while dragging). Using a controlled `value={state}` re-renders the Popover/Floating
 * UI on every frame AND pushes `el.value` back into Chromium's open native OS color dialog,
 * causing severe drag lag. Updating the swatch + hex input via refs keeps dragging at native
 * 60fps with zero React renders, committing only after the user pauses (300ms) or closes the
 * color dialog (`change` event / popover close).
 */
export function CustomColorPopover({
  value,
  isPreset,
  placeholder = '#9900EF',
  onCommit,
}: CustomColorPopoverProps) {
  const t = useTranslations();
  const [open, setOpen] = useState(false);
  const latestHexRef = useRef(value);
  const committedHexRef = useRef(value);
  const onCommitRef = useRef(onCommit);

  useEffect(() => {
    onCommitRef.current = onCommit;
  });

  useEffect(() => {
    // a value set from outside (e.g. a preset) replaces the draft: on touch the popover only closes
    // after that click, and closing would commit the old draft over it
    if (!open || value !== committedHexRef.current) latestHexRef.current = value;
    committedHexRef.current = value;
  }, [value, open]);

  const validValue = LIST_CONTEXT_COLOR_PATTERN.test(value.trim());

  const handleOpenChange = (nextOpen: boolean) => {
    if (nextOpen) {
      latestHexRef.current = value;
    } else if (latestHexRef.current !== committedHexRef.current) {
      committedHexRef.current = latestHexRef.current;
      onCommitRef.current(latestHexRef.current);
    }
    setOpen(nextOpen);
  };

  return (
    <Popover.Root
      open={open}
      onOpenChange={(e) => handleOpenChange(e.open)}
      positioning={{ placement: 'bottom-start' }}
      lazyMount
      unmountOnExit
    >
      <Popover.Trigger asChild>
        <Button
          size="xs"
          variant="subtle"
          borderRadius="full"
          px={2.5}
          h="28px"
          borderWidth={!isPreset && validValue ? '1px' : undefined}
          borderColor={!isPreset && validValue ? 'whiteAlpha.600' : undefined}
        >
          {!isPreset && validValue ? (
            <Box w="10px" h="10px" borderRadius="full" style={{ background: value }} />
          ) : (
            <LuPalette size={13} />
          )}
          {t('Lists.contexts-color-custom')}
        </Button>
      </Popover.Trigger>
      <Portal>
        <Popover.Positioner>
          <Popover.Content w="230px" bg="gray.800" borderColor="whiteAlpha.200">
            {open && (
              <CustomColorPopoverBody
                initialValue={value}
                placeholder={placeholder}
                latestHexRef={latestHexRef}
                committedHexRef={committedHexRef}
                onCommitRef={onCommitRef}
              />
            )}
          </Popover.Content>
        </Popover.Positioner>
      </Portal>
    </Popover.Root>
  );
}

function CustomColorPopoverBody({
  initialValue,
  placeholder,
  latestHexRef,
  committedHexRef,
  onCommitRef,
}: {
  initialValue: string;
  placeholder: string;
  latestHexRef: React.MutableRefObject<string>;
  committedHexRef: React.MutableRefObject<string>;
  onCommitRef: React.MutableRefObject<(hex: string) => void>;
}) {
  const t = useTranslations();
  const swatchBoxRef = useRef<HTMLLabelElement>(null);
  const colorInputRef = useRef<HTMLInputElement>(null);
  const hexInputRef = useRef<HTMLInputElement>(null);
  const timerRef = useRef<ReturnType<typeof setTimeout>>(undefined);
  const [showInvalid, setShowInvalid] = useState(false);

  const trimmedInitial = initialValue.trim();
  const initialValid = LIST_CONTEXT_COLOR_PATTERN.test(trimmedInitial);
  const initialNativeHex =
    initialValid && trimmedInitial.length === 7 ? trimmedInitial : FALLBACK_HEX;

  const commitNow = (hex: string) => {
    clearTimeout(timerRef.current);
    timerRef.current = undefined;
    latestHexRef.current = hex;
    if (hex !== committedHexRef.current) {
      committedHexRef.current = hex;
      onCommitRef.current(hex);
    }
  };

  const scheduleCommit = (hex: string, delayMs: number) => {
    latestHexRef.current = hex;
    clearTimeout(timerRef.current);
    timerRef.current = setTimeout(() => {
      timerRef.current = undefined;
      if (hex !== committedHexRef.current) {
        committedHexRef.current = hex;
        onCommitRef.current(hex);
      }
    }, delayMs);
  };

  // Native DOM `change` fires once when the user finishes picking a color in the OS dialog.
  useEffect(() => {
    const el = colorInputRef.current;
    if (!el) return;

    const handleNativeChange = () => {
      const hex = el.value;
      if (swatchBoxRef.current) swatchBoxRef.current.style.background = hex;
      if (hexInputRef.current) hexInputRef.current.value = hex;
      setShowInvalid(false);
      commitNow(hex);
    };

    el.addEventListener('change', handleNativeChange);
    return () => {
      el.removeEventListener('change', handleNativeChange);
      clearTimeout(timerRef.current);
    };
  }, []);

  const handleNativeInput = (e: React.FormEvent<HTMLInputElement>) => {
    const hex = e.currentTarget.value;
    // Direct DOM writes only — zero React state updates while actively dragging.
    if (swatchBoxRef.current) swatchBoxRef.current.style.background = hex;
    if (hexInputRef.current) hexInputRef.current.value = hex;
    if (showInvalid) setShowInvalid(false);
    scheduleCommit(hex, 300);
  };

  const handleTextInput = (e: React.ChangeEvent<HTMLInputElement>) => {
    const next = e.target.value;
    const trimmed = next.trim();
    const valid = LIST_CONTEXT_COLOR_PATTERN.test(trimmed);

    if (swatchBoxRef.current) {
      swatchBoxRef.current.style.background = valid ? trimmed : FALLBACK_HEX;
    }
    if (colorInputRef.current && valid && trimmed.length === 7) {
      colorInputRef.current.value = trimmed;
    }

    const nextInvalid = !!trimmed && !valid;
    if (nextInvalid !== showInvalid) setShowInvalid(nextInvalid);
    scheduleCommit(next, 200);
  };

  return (
    <Popover.Body p={3}>
      <Stack gap={2}>
        <Text fontSize="xs" fontWeight="semibold" color="gray.300">
          {t('Lists.contexts-color-custom')}
        </Text>
        <HStack gap={2}>
          <Box
            as="label"
            ref={swatchBoxRef}
            w="34px"
            h="32px"
            borderRadius="md"
            overflow="hidden"
            borderWidth="1px"
            borderColor="whiteAlpha.300"
            flexShrink={0}
            cursor="pointer"
            style={{ background: initialValid ? trimmedInitial : FALLBACK_HEX }}
          >
            <input
              ref={colorInputRef}
              type="color"
              defaultValue={initialNativeHex}
              onInput={handleNativeInput}
              style={{ opacity: 0, width: '100%', height: '100%', cursor: 'pointer' }}
            />
          </Box>
          <Input
            ref={hexInputRef}
            size="sm"
            variant="subtle"
            defaultValue={initialValue}
            maxLength={9}
            placeholder={placeholder}
            onChange={handleTextInput}
            onBlur={() => commitNow(hexInputRef.current?.value ?? latestHexRef.current)}
          />
        </HStack>
        {showInvalid && (
          <Text fontSize="xs" color="red.300">
            {t('Lists.contexts-color-invalid')}
          </Text>
        )}
      </Stack>
    </Popover.Body>
  );
}
