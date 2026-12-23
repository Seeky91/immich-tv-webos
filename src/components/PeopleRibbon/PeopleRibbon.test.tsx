import React from 'react';
import {fireEvent, render} from '@testing-library/react';
import {RepositoryProvider} from '../../domain/RepositoryContext';
import type {PhotoRepository} from '../../domain/PhotoRepository';
import {PeopleRibbon} from './PeopleRibbon';

const repository = {faceUrl: (id: string) => `http://immich.test/${id}`} as unknown as PhotoRepository;

test('a face blocked by the server policy is retried with CORS, then left as a plain disc', () => {
	const {container} = render(
		<RepositoryProvider repository={repository}>
			<PeopleRibbon people={[{id: 'p1', name: 'Alice', assetCount: 0}]} selectedPersonId={null} onSelectPerson={() => {}} isLoading={false} />
		</RepositoryProvider>,
	);
	const face = () => container.querySelector('img');
	expect(face()?.getAttribute('crossorigin')).toBeNull();
	fireEvent.error(face()!);
	expect(face()?.getAttribute('crossorigin')).toBe('anonymous');
	fireEvent.error(face()!);
	expect(face()).toBeNull();
	expect(container.textContent).toContain('Alice');
});
