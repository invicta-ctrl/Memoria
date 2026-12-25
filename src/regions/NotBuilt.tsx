import { Hammer } from 'lucide-react';
import { EmptyState, ScreenHeader } from '../components';
import { REGIONS } from '../core/regions.manifest';
import type { RegionId } from '../core/types';

/** The honest placeholder for a region that has no screen yet. */
export function NotBuilt({ region, slice }: { region: RegionId; slice: string }) {
  const definition = REGIONS.find((r) => r.id === region);
  return (
    <div className="screen">
      <ScreenHeader title={definition?.name ?? region} subtitle={definition?.brain} />
      <EmptyState icon={Hammer} title="Not built yet" description={`This screen arrives in slice ${slice}.`} />
    </div>
  );
}
