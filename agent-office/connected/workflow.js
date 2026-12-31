import { nextStep } from './decision.js';

export function workflow(job, deviceRequired = false) {
  const status = job?.status;
  const gates = job?.gates;

  let code = 'waiting';
  if (job?.integrity === false) code = 'blocked';
  else if (gates?.source === true) code = 'passed';
  else if (status === 'writing') code = 'active';
  else if (status === 'blocked') code = 'blocked';

  let review = 'waiting';
  if (code === 'passed') {
    if (gates?.review === 'accepted') review = 'passed';
    else if (gates?.review === 'changes') review = 'blocked';
    else if (status === 'reviewing') review = 'active';
  }

  let sandbox = 'waiting';
  if (review === 'passed') {
    if (gates?.sandbox === 'passed') sandbox = 'passed';
    else if (gates?.sandbox === 'failed') sandbox = 'blocked';
    else if (status === 'checking') sandbox = 'active';
  }

  let device = deviceRequired ? 'waiting' : 'skipped';
  if (sandbox === 'passed' && status === 'verified' && job?.deviceTest === true) device = 'passed';

  const next = status === 'verified' && sandbox === 'passed' && deviceRequired && device === 'waiting'
    ? 'Check on device'
    : nextStep(job).label;

  return {
    next,
    stages: [
      { id: 'code', state: code },
      { id: 'review', state: review },
      { id: 'sandbox', state: sandbox },
      { id: 'device', state: device }
    ]
  };
}
