// Mind: the whole map, drawn as Astral Brain draws it on the PC. It only reads.
import { useAppData } from '../../core/data-context';
import type { RegionProps } from '../../core/regions.manifest';
import { App } from './astral/App';

export default function MindRegion({ path }: RegionProps) {
  const { data } = useAppData();
  return data ? <App path={path} /> : <p className="loading">Loading your map.</p>;
}
