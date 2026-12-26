// Phosphor icons the shared set does not carry, drawn the same way as src/components/icons.tsx.
import skip from '@phosphor-icons/core/assets/regular/skip-forward.svg?raw';
import check from '@phosphor-icons/core/assets/bold/check-bold.svg?raw';
import plus from '@phosphor-icons/core/assets/bold/plus-bold.svg?raw';
import minus from '@phosphor-icons/core/assets/bold/minus-bold.svg?raw';
import arrow from '@phosphor-icons/core/assets/bold/arrow-right-bold.svg?raw';
import play from '@phosphor-icons/core/assets/bold/play-bold.svg?raw';
import left from '@phosphor-icons/core/assets/bold/caret-left-bold.svg?raw';
import right from '@phosphor-icons/core/assets/bold/caret-right-bold.svg?raw';
import type { IconType } from '../../../components/icons';

const shapes = (file: string) => file.slice(file.indexOf('>') + 1, file.lastIndexOf('</svg>'));

export const icon = (regular: string, fill = regular): IconType =>
  function Icon({ size = 24, filled, className }) {
    // The files are our own dependency, bundled at build time, so no outside text reaches the page.
    return <svg aria-hidden width={size} height={size} viewBox="0 0 256 256" fill="currentColor" className={className} dangerouslySetInnerHTML={{ __html: shapes(filled ? fill : regular) }} />;
  };

export const SkipIcon = icon(skip);
export const CheckBoldIcon = icon(check);
export const PlusBoldIcon = icon(plus);
export const MinusBoldIcon = icon(minus);
export const ArrowBoldIcon = icon(arrow);
export const PlayBoldIcon = icon(play);
export const PrevIcon = icon(left);
export const NextIcon = icon(right);
