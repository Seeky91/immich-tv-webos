import React, {useCallback, useEffect, useRef, useState} from 'react';
import {useRepository} from '../../domain/RepositoryContext';
import css from './Face.module.less';

/** The round portrait of a person, in the size of its parent. */
export const Face: React.FC<{personId: string}> = ({personId}) => {
	const repository = useRepository();
	// Immich v4 sends Cross-Origin-Resource-Policy: same-origin with faces, which blocks a plain
	// <img> from Chrome 73 on. A CORS request is exempt, and allowed wherever the API calls are.
	const [attempt, setAttempt] = useState<'plain' | 'cors' | 'unavailable'>('plain');
	const handleError = useCallback(() => setAttempt((current) => (current === 'plain' ? 'cors' : 'unavailable')), []);
	// Scrolled away before it came: its connection is for the faces now on screen (as in AssetCard).
	const imgRef = useRef<HTMLImageElement>(null);
	useEffect(() => {
		const img = imgRef.current;
		return () => {
			if (img && !img.complete) img.removeAttribute('src');
		};
	}, [attempt]);

	if (attempt === 'unavailable') return <div className={css.face} />;
	return (
		<img
			key={attempt}
			ref={imgRef}
			crossOrigin={attempt === 'cors' ? 'anonymous' : undefined}
			src={repository.faceUrl(personId)}
			className={css.face}
			alt=""
			onError={handleError}
		/>
	);
};

Face.displayName = 'Face';
