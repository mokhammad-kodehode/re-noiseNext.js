import fs from 'node:fs';
import path from 'node:path';

import { PRESETS } from '../presets';
import { CATEGORY_IDS, SOUNDS, isSoundId, soundsInCategory } from '../sounds';

describe('sound catalog', () => {
  it('has unique ids', () => {
    expect(new Set(SOUNDS.map((s) => s.id)).size).toBe(SOUNDS.length);
  });

  it('ships an audio file for every sound', () => {
    const dir = path.join(__dirname, '../../../assets/sounds');
    const missing = SOUNDS.filter((s) => !fs.existsSync(path.join(dir, `${s.id}.m4a`)));
    expect(missing.map((s) => s.id)).toEqual([]);
  });

  it('uses every category', () => {
    for (const category of CATEGORY_IDS)
      expect(soundsInCategory(category).length).toBeGreaterThan(0);
    expect(soundsInCategory('all')).toHaveLength(SOUNDS.length);
  });

  it('builds presets only from known sounds', () => {
    for (const preset of PRESETS) {
      expect(preset.layers.length).toBeGreaterThan(0);
      for (const layer of preset.layers) expect(isSoundId(layer.soundId)).toBe(true);
    }
  });
});
