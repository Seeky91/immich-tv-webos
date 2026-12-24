import React, {useCallback, useEffect, useRef, useState} from 'react';
import {useRepository} from '../../domain/RepositoryContext';
import type {PhotoRepository} from '../../domain/PhotoRepository';
import css from './Face.module.less';

// Immich v4 sends Cross-Origin-Resource-Policy: same-origin with faces, which blocks a plain <img> from Chrome 73 on.
// A CORS request is exempt, and allowed wherever the API calls are. Nothing tells which way a server wants before a
// face fails one way and loads the other: from then on, the next ones are asked that way first, instead of twice each.
type Way = 'plain' | 'cors';
const otherWay = (way: Way): Way => (way === 'plain' ? 'cors' : 'plain');
// By repository: each account opened, so each server, starts afresh.
const learnedWays = new WeakMap<PhotoRepository, Way>();

/** The round portrait of a person, in the size of its parent. */
export const Face: React.FC<{personId: string}> = ({personId}) => {
	const repository = useRepository();
	// Read once: a face already asked for goes by its own answer.
	const [firstWay] = useState<Way>(() => learnedWays.get(repository) ?? 'plain');
	const [failures, setFailures] = useState(0);
	const way = failures ? otherWay(firstWay) : firstWay;
	const handleError = useCallback(() => setFailures((count) => count + 1), []);
	const handleLoad = useCallback(() => {
		if (way !== firstWay) learnedWays.set(repository, way);
	}, [way, firstWay, repository]);
	// Scrolled away before it came: its connection is for the faces now on screen (as in AssetCard).
	const imgRef = useRef<HTMLImageElement>(null);
	useEffect(() => {
		const img = imgRef.current;
		return () => {
			if (img && !img.complete) img.removeAttribute('src');
		};
	}, [failures]);

	if (failures > 1) return <div className={css.face} />;
	return (
		<img
			key={way}
			ref={imgRef}
			crossOrigin={way === 'cors' ? 'anonymous' : undefined}
			src={repository.faceUrl(personId)}
			className={css.face}
			alt=""
			onError={handleError}
			onLoad={handleLoad}
		/>
	);
};

Face.displayName = 'Face';
