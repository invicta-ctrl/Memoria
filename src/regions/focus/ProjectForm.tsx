// A new project, with its first next step. How a new app's Focus starts.
import { useRef, useState, type FormEvent } from 'react';
import { Button, TextField } from '../../components';
import { useAppData } from '../../core/data-context';
import { PlusIcon } from '../../components/icons';

export function ProjectForm({ onAdded }: { onAdded: () => void }) {
  const { dispatch } = useAppData();
  const [name, setName] = useState('');
  const [step, setStep] = useState('');
  const [error, setError] = useState('');
  const busy = useRef(false);

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (busy.current) return;
    busy.current = true;
    const project = await dispatch({ type: 'project.add', name });
    const task = project.ok && step.trim() ? await dispatch({ type: 'task.add', projectId: project.id!, title: step }) : null;
    busy.current = false;
    // A refusal keeps what was typed.
    if (!project.ok) return setError(project.error.message);
    if (task && !task.ok) return setError(task.error.message);
    onAdded();
  };

  return (
    <form className="focus-form" onSubmit={(e) => void submit(e)} noValidate>
      <TextField label="Project" value={name} maxLength={60} onChange={(e) => { setName(e.target.value); setError(''); }} />
      <TextField label="Next step" hint="Optional" value={step} onChange={(e) => setStep(e.target.value)} enterKeyHint="done" />
      <p className="focus-error" role="alert">{error}</p>
      <Button type="submit" variant="primary" icon={PlusIcon} block>Add project</Button>
    </form>
  );
}
