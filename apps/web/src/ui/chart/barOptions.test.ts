/* eslint-disable @typescript-eslint/no-explicit-any -- inspección de la opción de ECharts en tests */
import { describe, expect, it } from 'vitest';
import { buildComparisonOption, buildDensityOption, buildWeeklyAverageOption } from './barOptions';

const palette = { CRITICAL: '#c', WARNING: '#w', INFO: '#i', OK: '#o', OFFLINE: '#f' };

describe('buildDensityOption', () => {
  it('una serie apilada por estado con nombre de texto y las zonas como categorías', () => {
    const option = buildDensityOption(
      [{ zone: 'Lobby', total: 2, counts: { CRITICAL: 1, WARNING: 0, INFO: 0, OK: 1, OFFLINE: 0 } }],
      palette,
    ) as Record<string, any>;
    expect(option.yAxis.data).toEqual(['Lobby']);
    expect(option.series.map((s: any) => s.name)).toEqual(['Crítico', 'Advertencia', 'Sin datos', 'Informativo', 'Normal']);
    expect(option.series.every((s: any) => s.stack === 'total' && s.type === 'bar')).toBe(true);
    expect(option.series[0].data).toEqual([1]);
  });
});

describe('buildComparisonOption', () => {
  it('dos barras con el mes anterior y el actual', () => {
    const option = buildComparisonOption({ unit: 'm³', current: 1234.5, previous: 1100.2, palette: ['#1', '#2'] }) as Record<string, any>;
    expect(option.xAxis.data).toEqual(['Mes anterior (mismo tramo)', 'Mes en curso']);
    expect(option.series[0].data.map((d: any) => d.value)).toEqual([1100.2, 1234.5]);
  });
  it('sin periodo anterior solo hay una barra', () => {
    const option = buildComparisonOption({ unit: 'kWh', current: 8420, previous: null, palette: ['#1', '#2'] }) as Record<string, any>;
    expect(option.xAxis.data).toEqual(['Mes en curso']);
  });
  it('el tooltip escapa la unidad y el nombre', () => {
    const option = buildComparisonOption({ unit: '<i>u</i>', current: 1, previous: null, palette: ['#1', '#2'] }) as Record<string, any>;
    const html: string = option.tooltip.formatter({ name: '<b>x</b>', value: 1 });
    expect(html).not.toContain('<');
    expect(html).toContain('&lt;i&gt;u&lt;/i&gt;');
    expect(html).toContain('&lt;b&gt;x&lt;/b&gt;');
  });
});

describe('tema y tooltip de densidad', () => {
  const theme = { text: '#aaa', muted: '#bbb', border: '#ccc' };
  it('aplica los colores del tema', () => {
    const d = buildDensityOption([], palette, theme) as Record<string, any>;
    expect(d.legend.textStyle.color).toBe('#aaa');
    expect(d.xAxis.axisLabel.color).toBe('#bbb');
    expect(d.yAxis.axisLine.lineStyle.color).toBe('#ccc');
    const c = buildComparisonOption({ unit: 'u', current: 1, previous: null, palette: ['#1', '#2'], theme }) as Record<string, any>;
    expect(c.textStyle.color).toBe('#aaa');
    expect(c.yAxis.splitLine.lineStyle.color).toBe('#ccc');
  });
  it('el tooltip de densidad escapa zona y estado', () => {
    const d = buildDensityOption([], palette) as Record<string, any>;
    const html: string = d.tooltip.formatter([{ name: '<z>', seriesName: '<s>', value: 2 }]);
    expect(html).toBe('&lt;z&gt;<br/>&lt;s&gt;: 2');
  });
});

describe('buildWeeklyAverageOption', () => {
  const colors = { ok: '#ok', warning: '#w', critical: '#c' };
  it('colorea cada barra según su nivel de anomalía', () => {
    const option = buildWeeklyAverageOption({
      unit: 'm³/h',
      labels: ['L', 'M', 'X', 'J', 'V', 'S', 'D'],
      averages: [3, 3, 3, 3, 4, 6, 9],
      levels: ['OK', 'OK', 'OK', 'OK', 'OK', 'WARNING', 'CRITICAL'],
      baseline: 3,
      colors,
    }) as Record<string, any>;
    expect(option.series[0].data.map((d: any) => d.itemStyle.color)).toEqual([
      '#ok', '#ok', '#ok', '#ok', '#ok', '#w', '#c',
    ]);
  });
  it('dibuja una línea punteada en el valor base', () => {
    const option = buildWeeklyAverageOption({
      unit: 'kW', labels: ['L'], averages: [5], levels: ['OK'], baseline: 5, colors,
    }) as Record<string, any>;
    expect(option.series[0].markLine.data).toEqual([{ yAxis: 5 }]);
  });
  it('sin línea base no dibuja markLine', () => {
    const option = buildWeeklyAverageOption({
      unit: 'kW', labels: ['L'], averages: [null], levels: ['OK'], baseline: null, colors,
    }) as Record<string, any>;
    expect(option.series[0].markLine).toBeUndefined();
  });
  it('el tooltip dice "Sin datos" para un día sin lecturas', () => {
    const option = buildWeeklyAverageOption({
      unit: 'm³/h', labels: ['L'], averages: [null], levels: ['OK'], baseline: null, colors,
    }) as Record<string, any>;
    expect(option.tooltip.formatter([{ name: 'L', value: null }])).toBe('L: Sin datos');
  });
});
