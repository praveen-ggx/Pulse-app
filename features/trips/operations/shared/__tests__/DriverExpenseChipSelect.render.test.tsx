import React from 'react';
import { fireEvent, render } from '@testing-library/react-native';
import { DriverExpenseChipSelect } from '../DriverExpenseChipSelect';

jest.mock('react-native', () => jest.requireActual('react-native'));

const OPTIONS = [
  { value: 'fuel', label: 'Fuel' },
  { value: 'toll', label: 'Toll' },
  { value: 'other', label: 'Other' },
] as const;

type V = (typeof OPTIONS)[number]['value'];

function renderSelect(props: Partial<React.ComponentProps<typeof DriverExpenseChipSelect<V>>> = {}) {
  const onChange = jest.fn();
  const utils = render(
    <DriverExpenseChipSelect<V>
      label="Category"
      options={OPTIONS}
      value="fuel"
      onChange={onChange}
      {...props}
    />,
  );
  return { onChange, ...utils };
}

describe('DriverExpenseChipSelect render (Expense page crash: `inline` was used but never destructured)', () => {
  it('renders the default (stacked) layout without throwing', () => {
    const { getByText } = renderSelect();
    expect(getByText('Category')).toBeTruthy();
    expect(getByText('Fuel')).toBeTruthy();
    expect(getByText('Change')).toBeTruthy();
  });

  it('renders the inline layout without throwing', () => {
    const { getByText } = renderSelect({ inline: true });
    expect(getByText('Category')).toBeTruthy();
    expect(getByText('Fuel')).toBeTruthy();
  });

  it('inline: tapping the summary opens the options and picking one calls onChange', () => {
    const { getByText, getByLabelText, onChange } = renderSelect({ inline: true });
    fireEvent.press(getByLabelText('Category: Fuel. Change'));
    fireEvent.press(getByText('Toll'));
    expect(onChange).toHaveBeenCalledWith('toll');
  });

  it('locked selection (disabled) renders in both layouts without throwing', () => {
    expect(() => renderSelect({ disabled: true })).not.toThrow();
    expect(() => renderSelect({ disabled: true, inline: true })).not.toThrow();
  });
});
