import React from 'react';
import {fireEvent, render} from '@testing-library/react';
import {RepositoryProvider} from '../../domain/RepositoryContext';
import type {PhotoRepository} from '../../domain/PhotoRepository';
import {Face} from './Face';

const connect = () => ({faceUrl: (id: string) => `/face/${id}`}) as unknown as PhotoRepository;
let repository: PhotoRepository;

const Faces: React.FC<{ids: string[]; from?: PhotoRepository}> = ({ids, from = repository}) => (
	<RepositoryProvider repository={from}>
		{ids.map((id) => (
			<Face key={id} personId={id} />
		))}
	</RepositoryProvider>
);
const face = (id: string) => document.querySelector<HTMLImageElement>(`img[src="/face/${id}"]`);
const how = (id: string) => {
	const img = face(id);
	return img && (img.getAttribute('crossorigin') ? 'cors' : 'plain');
};
const refuse = (id: string) => fireEvent.error(face(id)!);
const show = (id: string) => fireEvent.load(face(id)!);

beforeEach(() => {
	repository = connect();
});

test('a server that only gives faces with CORS is asked that way from the next face on', () => {
	const {rerender} = render(<Faces ids={['a', 'b']} />);
	expect([how('a'), how('b')]).toEqual(['plain', 'plain']);
	const pending = face('b');
	refuse('a');
	expect(how('a')).toBe('cors');
	show('a');

	rerender(<Faces ids={['a', 'b', 'c']} />);
	expect(how('c')).toBe('cors');
	// Already asked for: its own answer decides.
	expect(face('b')).toBe(pending);
	expect(how('b')).toBe('plain');

	// Those that come back on screen too.
	rerender(<Faces ids={['c']} />);
	rerender(<Faces ids={['a', 'c']} />);
	expect(how('a')).toBe('cors');
});

test('nothing changes for a server that gives them as they are', () => {
	const {rerender} = render(<Faces ids={['a']} />);
	show('a');
	rerender(<Faces ids={['a', 'b']} />);
	expect(how('b')).toBe('plain');
});

test('a face that fails both ways says nothing about the others', () => {
	const {rerender} = render(<Faces ids={['gone']} />);
	refuse('gone');
	refuse('gone');
	expect(face('gone')).toBeNull();
	rerender(<Faces ids={['gone', 'b']} />);
	expect(how('b')).toBe('plain');
});

test('another server starts afresh', () => {
	const {rerender, unmount} = render(<Faces ids={['a']} />);
	refuse('a');
	show('a');
	rerender(<Faces ids={['a', 'b']} />);
	expect(how('b')).toBe('cors');
	unmount();
	render(<Faces ids={['c']} from={connect()} />);
	expect(how('c')).toBe('plain');
});

test('what was learned from a passing failure is unlearned', () => {
	const {rerender} = render(<Faces ids={['a']} />);
	refuse('a');
	show('a');
	rerender(<Faces ids={['a', 'b']} />);
	refuse('b');
	expect(how('b')).toBe('plain');
	show('b');
	rerender(<Faces ids={['a', 'b', 'c']} />);
	expect(how('c')).toBe('plain');
});
