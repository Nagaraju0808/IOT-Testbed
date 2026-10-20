import { useCallback } from 'react';
import { captureDef } from '@/features/captures/def';
import { CaptureForm } from '@/features/captures/CaptureForm';
import { ResourceDetailPage } from '@/features/resources/ResourceDetailPage';
import { ResourceListPage } from '@/features/resources/ResourceListPage';
import { usePlain } from '@/hooks/useData';
import { useLookups } from '@/hooks/useLookups';
import type { Capture } from '@/types/db';

export function CapturesPage() {
  const lk = useLookups();
  const links = usePlain<{ capture_id: string; device_id: string }>('capture_devices');
  const augment = useCallback(
    (rows: Capture[]) => {
      const map = new Map<string, string[]>();
      for (const l of links.data ?? []) map.set(l.capture_id, [...(map.get(l.capture_id) ?? []), l.device_id]);
      return rows.map((r) => ({ ...r, __devices: map.get(r.id) ?? [] })) as Capture[];
    },
    [links.data],
  );
  return (
    <ResourceListPage
      def={captureDef}
      augment={augment}
      createForm={({ onSaved, onCancel, prefill }) => <CaptureForm lk={lk} original={null} prefill={prefill} onSaved={onSaved} onCancel={onCancel} />}
    />
  );
}

export function CaptureDetailPage() {
  const lk = useLookups();
  return (
    <ResourceDetailPage
      def={captureDef}
      editForm={({ original, onSaved, onCancel }) => <CaptureForm lk={lk} original={original} onSaved={onSaved} onCancel={onCancel} />}
    />
  );
}
