const steps = [
  'Paste request',
  'Extract details',
  'Quote Guard',
  'Project brief',
  'Ranked questions',
  'Edit & copy',
];
export function WorkflowRail({ step }: { step: number }) {
  return (
    <ol className="workflow" aria-label="Review progress">
      {steps.map((name, i) => (
        <li
          key={name}
          aria-current={step === i + 1 ? 'step' : undefined}
          className={step > i + 1 ? 'passed' : ''}
        >
          <b>0{i + 1}</b>
          <span>{name}</span>
        </li>
      ))}
    </ol>
  );
}
