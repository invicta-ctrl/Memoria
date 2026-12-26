// Phosphor icons (MIT), outline when idle and filled when selected. Only what is used here is bundled.
import house from '@phosphor-icons/core/assets/regular/house.svg?raw';
import houseFill from '@phosphor-icons/core/assets/fill/house-fill.svg?raw';
import heartbeat from '@phosphor-icons/core/assets/regular/heartbeat.svg?raw';
import heartbeatFill from '@phosphor-icons/core/assets/fill/heartbeat-fill.svg?raw';
import crosshair from '@phosphor-icons/core/assets/regular/crosshair.svg?raw';
import crosshairFill from '@phosphor-icons/core/assets/fill/crosshair-fill.svg?raw';
import barbell from '@phosphor-icons/core/assets/regular/barbell.svg?raw';
import barbellFill from '@phosphor-icons/core/assets/fill/barbell-fill.svg?raw';
import notePencil from '@phosphor-icons/core/assets/regular/note-pencil.svg?raw';
import notePencilFill from '@phosphor-icons/core/assets/fill/note-pencil-fill.svg?raw';
import repeat from '@phosphor-icons/core/assets/regular/repeat.svg?raw';
import repeatFill from '@phosphor-icons/core/assets/fill/repeat-fill.svg?raw';
import brain from '@phosphor-icons/core/assets/regular/brain.svg?raw';
import brainFill from '@phosphor-icons/core/assets/fill/brain-fill.svg?raw';
import network from '@phosphor-icons/core/assets/regular/share-network.svg?raw';
import networkFill from '@phosphor-icons/core/assets/fill/share-network-fill.svg?raw';
import core from '@phosphor-icons/core/assets/regular/cpu.svg?raw';
import coreFill from '@phosphor-icons/core/assets/fill/cpu-fill.svg?raw';
import more from '@phosphor-icons/core/assets/regular/dots-three.svg?raw';
import moreFill from '@phosphor-icons/core/assets/fill/dots-three-fill.svg?raw';
import plus from '@phosphor-icons/core/assets/regular/plus.svg?raw';
import close from '@phosphor-icons/core/assets/regular/x.svg?raw';
import check from '@phosphor-icons/core/assets/regular/check.svg?raw';
import caretLeft from '@phosphor-icons/core/assets/regular/caret-left.svg?raw';
import caretRight from '@phosphor-icons/core/assets/regular/caret-right.svg?raw';
import trash from '@phosphor-icons/core/assets/regular/trash.svg?raw';
import play from '@phosphor-icons/core/assets/regular/play.svg?raw';
import playFill from '@phosphor-icons/core/assets/fill/play-fill.svg?raw';
import pause from '@phosphor-icons/core/assets/regular/pause.svg?raw';
import turnLeft from '@phosphor-icons/core/assets/regular/arrow-counter-clockwise.svg?raw';
import turnRight from '@phosphor-icons/core/assets/regular/arrow-clockwise.svg?raw';
import undo from '@phosphor-icons/core/assets/regular/arrow-u-up-left.svg?raw';
import pencil from '@phosphor-icons/core/assets/regular/pencil-simple.svg?raw';
import microphone from '@phosphor-icons/core/assets/regular/microphone.svg?raw';
import stop from '@phosphor-icons/core/assets/regular/stop.svg?raw';
import stopFill from '@phosphor-icons/core/assets/fill/stop-fill.svg?raw';
import back from '@phosphor-icons/core/assets/regular/arrow-left.svg?raw';
import lock from '@phosphor-icons/core/assets/regular/lock.svg?raw';
import searchNone from '@phosphor-icons/core/assets/regular/magnifying-glass.svg?raw';
import warning from '@phosphor-icons/core/assets/regular/warning.svg?raw';
import desktop from '@phosphor-icons/core/assets/regular/desktop.svg?raw';
import phone from '@phosphor-icons/core/assets/regular/device-mobile.svg?raw';
import watch from '@phosphor-icons/core/assets/regular/watch.svg?raw';
import calendarDot from '@phosphor-icons/core/assets/regular/calendar-dot.svg?raw';
import flag from '@phosphor-icons/core/assets/regular/flag.svg?raw';
import run from '@phosphor-icons/core/assets/regular/person-simple-run.svg?raw';
import users from '@phosphor-icons/core/assets/regular/users.svg?raw';
import user from '@phosphor-icons/core/assets/regular/user.svg?raw';
import hash from '@phosphor-icons/core/assets/regular/hash.svg?raw';
import comment from '@phosphor-icons/core/assets/regular/chat-circle-text.svg?raw';
import checkSquare from '@phosphor-icons/core/assets/regular/check-square.svg?raw';
import circle from '@phosphor-icons/core/assets/regular/circle.svg?raw';
import checkCircle from '@phosphor-icons/core/assets/regular/check-circle.svg?raw';
import checkCircleFill from '@phosphor-icons/core/assets/fill/check-circle-fill.svg?raw';
import meal from '@phosphor-icons/core/assets/regular/fork-knife.svg?raw';
import moon from '@phosphor-icons/core/assets/regular/moon.svg?raw';
import minus from '@phosphor-icons/core/assets/regular/minus.svg?raw';
import caretDown from '@phosphor-icons/core/assets/regular/caret-down.svg?raw';
import timer from '@phosphor-icons/core/assets/regular/timer.svg?raw';

export interface IconProps {
  size?: number;
  /** The selected state. */
  filled?: boolean;
  className?: string;
}

export type IconType = (props: IconProps) => React.JSX.Element;

const shapes = (file: string) => file.slice(file.indexOf('>') + 1, file.lastIndexOf('</svg>'));

const icon = (regular: string, fill = regular): IconType =>
  function Icon({ size = 24, filled, className }: IconProps) {
    // The files are our own dependency, bundled at build time, so no outside text reaches the page.
    return <svg aria-hidden width={size} height={size} viewBox="0 0 256 256" fill="currentColor" className={className} dangerouslySetInnerHTML={{ __html: shapes(filled ? fill : regular) }} />;
  };

export const HouseIcon = icon(house, houseFill);
export const HeartbeatIcon = icon(heartbeat, heartbeatFill);
export const CrosshairIcon = icon(crosshair, crosshairFill);
export const BarbellIcon = icon(barbell, barbellFill);
export const NotePencilIcon = icon(notePencil, notePencilFill);
export const RepeatIcon = icon(repeat, repeatFill);
export const BrainIcon = icon(brain, brainFill);
export const NetworkIcon = icon(network, networkFill);
export const CoreIcon = icon(core, coreFill);
export const MoreIcon = icon(more, moreFill);
export const PlusIcon = icon(plus);
export const CloseIcon = icon(close);
export const CheckIcon = icon(check);
export const CaretLeftIcon = icon(caretLeft);
export const CaretRightIcon = icon(caretRight);
export const TrashIcon = icon(trash);
export const PlayIcon = icon(play, playFill);
export const PauseIcon = icon(pause);
export const TurnLeftIcon = icon(turnLeft);
export const TurnRightIcon = icon(turnRight);
export const UndoIcon = icon(undo);
export const PencilIcon = icon(pencil);
export const MicrophoneIcon = icon(microphone);
export const StopIcon = icon(stop, stopFill);
export const BackIcon = icon(back);
export const LockIcon = icon(lock);
export const SearchNoneIcon = icon(searchNone);
export const WarningIcon = icon(warning);
export const DesktopIcon = icon(desktop);
export const PhoneIcon = icon(phone);
export const WatchIcon = icon(watch);
export const CalendarDotIcon = icon(calendarDot);
export const FlagIcon = icon(flag);
export const RunIcon = icon(run);
export const UsersIcon = icon(users);
export const UserIcon = icon(user);
export const HashIcon = icon(hash);
export const CommentIcon = icon(comment);
export const CheckSquareIcon = icon(checkSquare);
export const CircleIcon = icon(circle);
export const CheckCircleIcon = icon(checkCircle, checkCircleFill);
export const MealIcon = icon(meal);
export const MoonIcon = icon(moon);
export const MinusIcon = icon(minus);
export const CaretDownIcon = icon(caretDown);
export const TimerIcon = icon(timer);
