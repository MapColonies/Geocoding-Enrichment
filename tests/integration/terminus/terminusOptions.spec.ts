import jsLogger from '@map-colonies/js-logger';
import { trace } from '@opentelemetry/api';
import { DependencyContainer } from 'tsyringe';
import { SERVICES } from '../../../src/common/constants';
import { registerExternalValues } from '../../../src/containerConfig';
import { getTerminusOptions } from '../../../src/terminusOptions';

describe('terminus options', function () {
  const trigger = jest.fn();
  let container: DependencyContainer;

  beforeAll(async function () {
    container = await registerExternalValues({
      override: [
        { token: SERVICES.LOGGER, provider: { useValue: jsLogger({ enabled: false }) } },
        { token: SERVICES.TRACER, provider: { useValue: trace.getTracer('testTracer') } },
        { token: SERVICES.CLEANUP_REGISTRY, provider: { useValue: { trigger } } },
      ],
      useChild: true,
    });
  });

  it('should register only the health check paths', function () {
    const options = getTerminusOptions(container);

    expect(Object.keys(options.healthChecks ?? {})).toEqual(['/liveness']);
  });

  it('should trigger the cleanup registry when terminus calls onSignal', async function () {
    const options = getTerminusOptions(container);

    await options.onSignal?.();

    expect(trigger).toHaveBeenCalledTimes(1);
  });
});
