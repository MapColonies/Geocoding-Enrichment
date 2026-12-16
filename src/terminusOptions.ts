import { TerminusOptions } from '@godaddy/terminus';
import { DependencyContainer } from 'tsyringe';

const LIVENESS_PATH = '/liveness';

export const getTerminusOptions = (container: DependencyContainer): TerminusOptions => {
  const stubHealthCheck = async (): Promise<void> => Promise.resolve();

  return {
    healthChecks: { [LIVENESS_PATH]: stubHealthCheck },
    onSignal: container.resolve('onSignal'),
  };
};
