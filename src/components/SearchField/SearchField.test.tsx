import React from 'react';
import {fireEvent, render, screen} from '@testing-library/react';
import {SearchField} from './SearchField';
import {forceFocus} from '../../utils/spotlight';

jest.mock('../../utils/spotlight', () => ({
	...jest.requireActual('../../utils/spotlight'),
	forceFocus: jest.fn(),
}));

jest.mock('@enact/sandstone/Input', () => {
	const {useRef} = jest.requireActual('react');
	const InputPopup = ({open, value, title, onComplete, onClose}: any) => {
		const inputRef = useRef(null);
		if (!open) return null;
		return (
			<div role="dialog" aria-label={title}>
				<input ref={inputRef} aria-label="text" defaultValue={value} />
				<button
					onClick={() => {
						onComplete({value: inputRef.current.value});
						onClose();
					}}
				>
					done
				</button>
				<button onClick={onClose}>cancel</button>
			</div>
		);
	};
	return {InputPopup};
});

function renderField(value = '') {
	const onChange = jest.fn();
	const onTypingChange = jest.fn();
	render(
		<SearchField
			value={value}
			onChange={onChange}
			onTypingChange={onTypingChange}
			placeholder="Find an album"
			spotlightId="album-filter"
			popupTitle="Find an album"
		/>
	);
	return {onChange, onTypingChange};
}

describe('SearchField', () => {
	beforeEach(() => (forceFocus as jest.Mock).mockClear());

	test('shows its placeholder until there is a text, and offers to clear only then', () => {
		renderField();
		expect(screen.getByText('Find an album')).toBeTruthy();
		expect(screen.queryByLabelText('Clear')).toBeNull();
	});

	test('opens a popup holding the current text, and reports what was typed, trimmed', () => {
		const {onChange, onTypingChange} = renderField('noel');
		fireEvent.click(screen.getByText('noel'));
		expect(onTypingChange).toHaveBeenLastCalledWith(true);
		const input = screen.getByLabelText('text') as HTMLInputElement;
		expect(input.value).toBe('noel');

		fireEvent.change(input, {target: {value: '  noel 2016 '}});
		fireEvent.click(screen.getByText('done'));
		expect(onChange).toHaveBeenCalledWith('noel 2016');
		expect(onTypingChange).toHaveBeenLastCalledWith(false);
		expect(screen.queryByRole('dialog')).toBeNull();
	});

	test('keeps the text when the popup is cancelled', () => {
		const {onChange, onTypingChange} = renderField('noel');
		fireEvent.click(screen.getByText('noel'));
		fireEvent.click(screen.getByText('cancel'));
		expect(onChange).not.toHaveBeenCalled();
		expect(onTypingChange).toHaveBeenLastCalledWith(false);
	});

	test('clears in one press, moving focus to the field before the button goes away', () => {
		const {onChange} = renderField('noel');
		fireEvent.click(screen.getByLabelText('Clear'));
		expect(forceFocus).toHaveBeenCalledWith('album-filter');
		expect(onChange).toHaveBeenCalledWith('');
	});
});
