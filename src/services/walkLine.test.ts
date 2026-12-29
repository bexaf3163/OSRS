import { describe, expect, it, vi } from 'vitest';

const request = vi.fn();
vi.mock('./worldRoutes', () => ({ requestWorldRoutes: (...args: unknown[]) => request(...args) }));
const { answerWalk } = await import('./walkLine');

const from = { x: 3222, y: 3218, plane: 0 }, to = { x: 3213, y: 3424, plane: 0 };
const transport = () => ({ request: vi.fn(async () => ({ ok: true, status: 200 })) });

describe('the walk line of the game', () => {
  it('answers the plugin with the bends of the walk', async () => {
    request.mockResolvedValue({ corners: [from, { x: 3230, y: 3230, plane: 0 }, to], foes: { text: 'White wolf (level 25)', left: 40 } });
    const t = transport();
    await answerWalk({ from, to, level: 3, plain: true }, t as never);
    expect(request).toHaveBeenCalledWith(expect.anything(), from, [to], 'corners', { level: 3, plain: true });
    expect(t.request).toHaveBeenCalledWith('POST', '/walk', { to, way: '3222,3218,0 3230,3230,0 3213,3424,0', foes: 'White wolf (level 25)', foesLeft: 40 });
  });
  it('says so when no walk is known, and stays silent on a bad or replaced question', async () => {
    const t = transport();
    request.mockResolvedValue({ corners: null });
    await answerWalk({ from, to }, t as never);
    expect(t.request).toHaveBeenCalledWith('POST', '/walk', { to, way: '' });
    // Another cave: the game then points at the way out of this one (plugin 2.339.0).
    request.mockResolvedValue({ corners: null, apart: true });
    await answerWalk({ from, to }, t as never);
    expect(t.request).toHaveBeenLastCalledWith('POST', '/walk', { to, way: '', apart: true });
    // Through a cave: the bends end at its hole (plugin 2.342.0).
    request.mockResolvedValue({ corners: [from], cave: true, acts: [{ i: 0, id: 7, action: 'Enter Cave' }] });
    await answerWalk({ from, to }, t as never);
    expect(t.request).toHaveBeenLastCalledWith('POST', '/walk', expect.objectContaining({ cave: true, acts: [{ i: 0, id: 7, action: 'Enter Cave' }] }));
    t.request.mockClear();
    request.mockResolvedValue(null);
    await answerWalk({ from, to }, t as never);
    await answerWalk({ from: { x: 'a' }, to }, t as never);
    expect(t.request).not.toHaveBeenCalled();
  });
});
