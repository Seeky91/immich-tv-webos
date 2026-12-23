import React from 'react';
import {useLanguage} from '../i18n';
import {formatBucketDate} from '../utils/FormattingService';
import css from './DateHeader.module.less';

interface DateHeaderProps {
	timeBucket: string;
}

export const DateHeader: React.FC<DateHeaderProps> = React.memo(({timeBucket}) => {
	useLanguage();
	return (
		<div className={css.dateHeader} data-spotlight-disabled="true">
			{formatBucketDate(timeBucket)}
		</div>
	);
});

DateHeader.displayName = 'DateHeader';
