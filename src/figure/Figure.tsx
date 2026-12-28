// The still figure with its lit muscles on top, and labels drawn like a technical drawing.
import { useEffect, useState, type CSSProperties } from 'react';
import { plannedMuscles } from '../core/rules';
import { useThemeName } from '../core/theme';
import type { AppData, DayKey } from '../core/types';
import { CROPS, layers, PICTURE_SHARE, placeLabels, SIZE, type Crop, type Label, type Lit, type View } from './layers';
import { PICTURES, poseFile, type PoseId } from './poses';
import './figure.css';

interface Props {
  view: View;
  lit?: Lit;
  crop?: Crop;
  /** The one description of the whole picture. */
  alt: string;
  labels?: Label[];
}

const pct = (share: number) => `${share * 100}%`;

/** The pictures are asked for after the first paint; their box already has their shape. */
function usePainted(): boolean {
  const [painted, setPainted] = useState(false);
  useEffect(() => setPainted(true), []);
  return painted;
}

export function Figure({ view, lit = {}, crop = 'full', alt, labels = [] }: Props) {
  const theme = useThemeName();
  const painted = usePainted();
  const { top, bottom } = CROPS[crop];
  const placed = placeLabels(view, labels, crop);
  const share = placed.length ? PICTURE_SHARE : 1;
  const up = pct(-top / (bottom - top));

  return (
    <div className="figure" role="img" aria-label={[alt, ...placed.map((l) => l.text)].join(' ')} style={{ aspectRatio: SIZE.width / (SIZE.height * (bottom - top) * share) }}>
      <div className="figure-picture" style={{ width: pct(share) }}>
        {painted && layers(theme, view, lit).map(({ part, src, opacity }) => (
          <img key={part} src={src} alt="" width={SIZE.width} height={SIZE.height} loading="lazy" decoding="async" data-part={part} style={{ top: up, opacity }} />
        ))}
      </div>
      {placed.length > 0 && (
        <svg className="figure-labels" aria-hidden="true">
          {placed.map((label) => {
            const lines = label.text.split(', ');
            return (
              <g key={label.muscle}>
                <line x1={pct(label.x)} y1={pct(label.y)} x2={pct(PICTURE_SHARE)} y2={pct(label.at)} />
                <circle cx={pct(label.x)} cy={pct(label.y)} r="3" />
                <text y={pct(label.at)}>
                  {lines.map((line, i) => <tspan key={i} x={pct(PICTURE_SHARE)} dx="4" dy={i ? '1.2em' : lines.length > 1 ? '-0.2em' : '0.35em'}>{line}</tspan>)}
                </text>
              </g>
            );
          })}
        </svg>
      )}
    </div>
  );
}

/**
 * A pose, or without one the standing figure, at the scale of its place: the place sets --p, CSS pixels for each metre,
 * and every body in it has the same size and stands on the same floor line (figure.css).
 */
export function Posed({ pose, view = 'front', lit, alt }: { pose: PoseId | null; view?: View; lit?: Lit; alt: string }) {
  const theme = useThemeName();
  const painted = usePainted();
  const { w, h, ppm, floorRow } = PICTURES[pose ?? view];
  return (
    <div className="posed" style={{ '--w': w / ppm, '--under': (h - floorRow) / ppm } as CSSProperties}>
      {pose ? (
        <div className="figure" role="img" aria-label={alt} style={{ aspectRatio: w / h }}>
          {painted && <img src={poseFile(theme, pose)} alt="" width={w} height={h} loading="lazy" decoding="async" data-pose={pose} />}
        </div>
      ) : <Figure view={view} lit={lit} alt={alt} />}
    </div>
  );
}

/** The front of the figure with what today's plan works. Plain until the data is in. */
export function TodayFigure({ data, today }: { data?: AppData | null; today: DayKey }) {
  const lit = data ? plannedMuscles(data, today) : {};
  const planned = Object.keys(lit);
  return <Figure view="front" lit={lit} alt={planned.length ? `Body figure. Planned today: ${planned.join(', ')}.` : 'Body figure.'} />;
}
