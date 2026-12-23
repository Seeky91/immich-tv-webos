import React from 'react';
import Icon from '@enact/sandstone/Icon';
import ri from '@enact/ui/resolution';
import css from './Glyph.module.less';

// Drawn here, in the stroke of Sandstone's icons, because it has none that says this.
const DRAWINGS = {
	compass: (
		<>
			<circle cx="18" cy="18" r="14" />
			<path d="M24 12l-3.6 8.4L12 24l3.6-8.4z" />
		</>
	),
	archive: <path d="M4 6.5h28v7H4zM6.5 13.5v16h23v-16M14 19.5h8" />,
};

interface GlyphProps {
	/** One of the drawings above, or the name of a Sandstone icon. */
	name: string;
	/** Side of its square, in 4K-space px. */
	size: number;
}

const isDrawn = (name: string): name is keyof typeof DRAWINGS => Object.prototype.hasOwnProperty.call(DRAWINGS, name);

/** An icon beside a text that says the same: a screen reader leaves it out. */
export const Glyph: React.FC<GlyphProps> = ({name, size}) =>
	isDrawn(name) ? (
		<svg className={css.drawing} width={ri.scale(size)} height={ri.scale(size)} viewBox="0 0 36 36" aria-hidden="true">
			{DRAWINGS[name]}
		</svg>
	) : (
		<Icon className={css.glyph} size={size} aria-hidden="true">
			{name}
		</Icon>
	);

Glyph.displayName = 'Glyph';
