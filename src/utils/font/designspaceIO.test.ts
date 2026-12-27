import { describe, it, expect } from 'vitest';
import { buildDesignspaceXml, parseDesignspaceXml } from './designspaceIO';
import type { MultiAxisConfigItem } from './variableFont';

describe('designspaceIO', () => {
  const axes: MultiAxisConfigItem[] = [
    { tag: 'wght', enabled: true, minValue: 100, defaultValue: 400, maxValue: 900 },
    { tag: 'wdth', enabled: true, minValue: 75, defaultValue: 100, maxValue: 125 },
    { tag: 'slnt', enabled: false, minValue: -12, defaultValue: 0, maxValue: 0 },
  ];

  it('roundtrips axes, sources, and named instances via DesignSpace v5.0 XML', () => {
    const xml = buildDesignspaceXml({
      familyName: 'Kana Sans',
      axes,
      masterSlotLabels: [
        { slot: 'thin', name: 'Thin', axisTag: 'wght', value: 100 },
        { slot: 'bold', name: 'Bold', axisTag: 'wght', value: 900 },
      ],
      includeNamedInstances: true,
    });

    expect(xml).toContain('<designspace format="5.0">');
    expect(xml).toContain('tag="wght"');
    expect(xml).toContain('tag="wdth"');
    expect(xml).not.toContain('tag="slnt"');

    const parsed = parseDesignspaceXml(xml);
    expect(parsed.formatVersion).toBe('5.0');
    expect(parsed.axes).toHaveLength(4);
    expect(parsed.axes.filter((a) => a.enabled).map((a) => a.tag)).toEqual(['wght', 'wdth']);
    expect(parsed.axes.find((a) => a.tag === 'wght')).toMatchObject({
      enabled: true,
      minValue: 100,
      defaultValue: 400,
      maxValue: 900,
    });
    expect(parsed.axes.find((a) => a.tag === 'slnt')?.enabled).toBe(false);
    expect(parsed.sources.length).toBeGreaterThanOrEqual(3);
    expect(parsed.instances.length).toBeGreaterThan(0);
  });

  it('rejects XML documents containing DOCTYPE or ENTITY declarations', () => {
    const xxe = `<?xml version="1.0"?><!DOCTYPE foo [<!ENTITY xxe "bar">]><designspace format="5.0"><axes/></designspace>`;
    expect(() => parseDesignspaceXml(xxe)).toThrow();
  });

  it('rejects oversized XML payloads', () => {
    const huge = `<designspace format="5.0">${' '.repeat(2 * 1024 * 1024 + 10)}</designspace>`;
    expect(() => parseDesignspaceXml(huge)).toThrow();
  });

  it('ignores commented-out axes, handles self-closing entries, and rejects empty numeric bounds', () => {
    const xml = `<?xml version="1.0" encoding="UTF-8"?>
<designspace format="5.0">
  <axes>
    <!-- <axis tag="slnt" name="Slant" minimum="-12" default="0" maximum="0"/> -->
    <axis tag="wght" name="Weight" minimum="300" default="400" maximum="700"/>
    <axis tag="wdth" name="Width" minimum="" default="100" maximum="125"/>
  </axes>
  <sources>
    <source filename="SelfClosing.ufo" name="sc"/>
    <source filename="Bold.ufo" name="bold">
      <location><dimension name="Weight" xvalue="700"/></location>
    </source>
  </sources>
  <instances>
    <instance familyname="Test" stylename="Empty"/>
  </instances>
</designspace>`;
    const parsed = parseDesignspaceXml(xml);
    expect(parsed.axes.filter((a) => a.enabled).map((a) => a.tag)).toEqual(['wght']);
    expect(parsed.sources).toHaveLength(2);
    expect(parsed.instances).toHaveLength(1);
    expect(parsed.warnings.length).toBeGreaterThan(0);
  });
});
