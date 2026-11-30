import { Checkbox } from '@chakra-ui/react';

type Props = {
  children: React.ReactNode;
  value?: string;
  checklist?: string[];
  disabled?: boolean;
  onChange?: (newValue: string) => void;
};

const getCheckState = (value?: string, checklist?: string[]) => {
  if (!checklist || !value) return { isChecked: false, isIndefinite: false };

  const lowerValue = value.toLowerCase();
  const lowerChecklist = checklist.map((i) => i.toLowerCase());

  if (lowerChecklist.includes(lowerValue)) return { isChecked: true, isIndefinite: false };
  if (lowerChecklist.includes(`!${lowerValue}`)) return { isChecked: true, isIndefinite: true };

  return { isChecked: false, isIndefinite: false };
};

const NegCheckbox = (props: Props) => {
  // derived from props on every render: the parent's checklist is the only source of truth
  const { isChecked, isIndefinite } = getCheckState(props.value, props.checklist);
  const checkedState = props.disabled ? false : isIndefinite ? 'indeterminate' : isChecked;

  const handleChange = () => {
    if (props.disabled) return;
    if (isChecked && !isIndefinite) {
      if (props.onChange) props.onChange(`!${props.value}`);
    } else if (isChecked && isIndefinite) {
      if (props.onChange) props.onChange('');
    } else {
      if (props.onChange && props.value) props.onChange(props.value);
    }
  };

  return (
    <Checkbox.Root
      checked={checkedState}
      colorPalette={isIndefinite ? 'red' : undefined}
      onCheckedChange={handleChange}
      value={props.value}
      disabled={props.disabled}
      size="sm"
      cursor={props.disabled ? 'not-allowed' : 'pointer'}
    >
      <Checkbox.HiddenInput />
      <Checkbox.Control
        borderColor={'whiteAlpha.300'}
        borderWidth="2px"
        cursor={props.disabled ? 'not-allowed' : 'pointer'}
      />
      <Checkbox.Label>{props.children}</Checkbox.Label>
    </Checkbox.Root>
  );
};

export default NegCheckbox;
