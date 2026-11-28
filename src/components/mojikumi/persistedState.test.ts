import { describe, expect, it } from 'vitest';
import { createDefaultMojikumiPersistedState, readMojikumiConfig } from './persistedState';
import { createDefaultProject } from '../../utils/font/projectDefaults';
import { FontProject, MojikumiConfig } from '../../types';

function makeConfig(preset: MojikumiConfig['preset']): MojikumiConfig {
  const base = createDefaultMojikumiPersistedState(createDefaultProject()).currentConfig;
  return { ...base, preset };
}

describe('mojikumi config location (L8)', () => {
  it('prefers openTypeFeatures.mojikumi over the old mojikumiSettings', () => {
    const project = createDefaultProject();
    project.openTypeFeatures = {
      enabled: true,
      verticalWriting: { enabled: true, defaultVertAdvance: 1000, vertOriginY: 880, substitutions: [] },
      ligatures: [],
      customKerningPairs: [],
      mojikumi: makeConfig('tsume'),
    };
    project.mojikumiSettings = makeConfig('beta');
    expect(readMojikumiConfig(project)?.preset).toBe('tsume');
    expect(createDefaultMojikumiPersistedState(project).currentConfig.preset).toBe('tsume');
  });

  it('falls back to mojikumiSettings for projects saved before the move', () => {
    const project: FontProject = createDefaultProject();
    project.mojikumiSettings = makeConfig('beta');
    expect(readMojikumiConfig(project)?.preset).toBe('beta');
    expect(createDefaultMojikumiPersistedState(project).currentConfig.preset).toBe('beta');
  });

  it('returns undefined when neither location has a config', () => {
    expect(readMojikumiConfig(createDefaultProject())).toBeUndefined();
  });
});
