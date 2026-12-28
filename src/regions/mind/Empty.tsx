// What Mind shows before anything is saved: one line and the way to the first note.
import { buttonVariants, EmptyState } from '../../components';
import { BrainIcon } from '../../components/icons';
import { href } from '../../core/router';

export const writeNote = <a className={buttonVariants({ variant: 'primary' })} href={href('notes', 'new')}>Write a note</a>;

export const EmptyMind = () => <EmptyState icon={BrainIcon} title="Your notes, workouts and finished tasks become a map here." action={writeNote} />;
