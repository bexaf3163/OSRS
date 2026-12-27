import { readFileSync } from 'node:fs';
import { expect, it } from 'vitest';

// The walkthrough of Enakhra's Lament asked for "32&nbsp;kg of sandstone" until 2.305.0.
it.each(['authored/questStages', 'generated/fundingWiki', 'generated/wornGear'])('%s holds no Wiki or HTML markup', (name) => {
  expect(readFileSync(`src/data/${name}.json`, 'utf8').match(/&#?\w+;|<\/?(?:sup|span|br|small)\b|\{\{|\]\]|\( (?=\w)/g) ?? []).toEqual([]);
});
