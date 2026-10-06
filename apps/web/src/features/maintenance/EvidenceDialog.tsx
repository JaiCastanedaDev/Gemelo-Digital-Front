import type { MaintenanceTask } from '@gd/api';
import { Dialog } from '../../ui/Dialog';
import { ProtectedFile } from '../files/ProtectedFile';

export function EvidenceDialog({ task, onClose }: { task: MaintenanceTask; onClose: () => void }) {
  return (
    <Dialog title="Evidencia" size="wide" onClose={onClose}>
      <p>{task.description}</p>
      {task.evidence_url ? (
        <ProtectedFile url={task.evidence_url} label={`Evidencia de: ${task.description}`} />
      ) : (
        <p>Esta tarea no tiene evidencia.</p>
      )}
    </Dialog>
  );
}
