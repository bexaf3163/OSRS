package com.osrspath.bridge;

import java.util.ArrayList;
import java.util.List;

/**
 * What a quest line draws in the game, as in Quest Helper. StageLine.w is the walk where the straight arrow misleads: through a maze, past
 * guards, round traps; its points are [x, y, plane], and null breaks the line (a door, a ladder). m are tiles and u buttons.
 */
final class QuestWay
{
	/** The longest way of the app is 1,500 characters. */
	static final int MAX = 4000;
	/** Farther from the way than this the player is not on it yet: the arrow points at the place itself. */
	static final int REACH = 12;

	private QuestWay()
	{
	}

	/** "3222,9618,0 3224,9618,0 | 3230,9634,0"; null for a bad text. */
	static int[][] parse(String w)
	{
		if (w == null || w.length() > MAX || !w.matches("\\d{1,5},\\d{1,5},[0-3]( (\\||\\d{1,5},\\d{1,5},[0-3]))+"))
		{
			return null;
		}
		String[] parts = w.split(" ");
		int[][] out = new int[parts.length][];
		for (int i = 0; i < parts.length; i++)
		{
			if (!parts[i].equals("|"))
			{
				String[] p = parts[i].split(",");
				out[i] = new int[]{Integer.parseInt(p[0]), Integer.parseInt(p[1]), Integer.parseInt(p[2])};
			}
		}
		return out;
	}

	/** "s2856,9730,0 d2767,2768,0": a safespot, a trap, or t for a tile to use; null for a bad text. */
	static List<ActiveTarget.GroundTile> marks(String m)
	{
		if (m.length() > MAX || !m.matches("[sdt]\\d{1,5},\\d{1,5},[0-3]( [sdt]\\d{1,5},\\d{1,5},[0-3])*"))
		{
			return null;
		}
		List<ActiveTarget.GroundTile> out = new ArrayList<>();
		for (String part : m.split(" "))
		{
			String[] p = part.substring(1).split(",");
			ActiveTarget.GroundTile t = new ActiveTarget.GroundTile();
			t.setX(Integer.parseInt(p[0]));
			t.setY(Integer.parseInt(p[1]));
			t.setPlane(Integer.parseInt(p[2]));
			t.setLabel(part.charAt(0) == 's' ? "Safespot" : part.charAt(0) == 'd' ? "Trap" : null);
			t.setColor(part.charAt(0) == 's' ? "#5adc78" : part.charAt(0) == 'd' ? "#eb5a50" : "#ffd25a");
			out.add(t);
		}
		return out;
	}

	/** "247.68 718.12.9": [group, child] and the number in a list; null for a bad text. */
	static List<int[]> buttons(String u)
	{
		if (u.length() > MAX || !u.matches("\\d{1,4}(\\.\\d{1,4}){1,2}( \\d{1,4}(\\.\\d{1,4}){1,2})*"))
		{
			return null;
		}
		List<int[]> out = new ArrayList<>();
		for (String part : u.split(" "))
		{
			out.add(java.util.Arrays.stream(part.split("\\.")).mapToInt(Integer::parseInt).toArray());
		}
		return out;
	}

	/** The point the arrow leads to: the end of the piece nearest to the player. null away from the way, and at its end. */
	static int[] next(int[][] way, int x, int y, int plane)
	{
		int best = -1;
		double near = REACH;
		for (int i = 0; i + 1 < way.length; i++)
		{
			double d = piece(way, i, plane) ? distance(way[i], way[i + 1], x, y) : Double.MAX_VALUE;
			// On a bend both pieces are as near: the later one leads on.
			if (d <= near)
			{
				near = d;
				best = i;
			}
		}
		if (best < 0)
		{
			return null;
		}
		int to = best + 1;
		if (Math.max(Math.abs(way[to][0] - x), Math.abs(way[to][1] - y)) > 1)
		{
			return way[to];
		}
		return piece(way, to, plane) ? way[to + 1] : null;
	}

	/** Tiles left to the end of the way from here, over all its bends; -1 away from the way. */
	static int left(int[][] way, int x, int y, int plane)
	{
		int[] to = next(way, x, y, plane);
		if (to == null)
		{
			return -1;
		}
		int left = Math.max(Math.abs(to[0] - x), Math.abs(to[1] - y));
		for (int i = java.util.Arrays.asList(way).indexOf(to); i + 1 < way.length && way[i] != null && way[i + 1] != null; i++)
		{
			left += Math.max(Math.abs(way[i + 1][0] - way[i][0]), Math.abs(way[i + 1][1] - way[i][1]));
		}
		return left;
	}

	/** The way's tiles within reach of the player, to draw; null breaks the line. */
	static List<int[]> tiles(int[][] way, int x, int y, int plane, int reach)
	{
		List<int[]> out = new ArrayList<>();
		for (int i = 0; i + 1 < way.length; i++)
		{
			if (!piece(way, i, plane))
			{
				gap(out);
				continue;
			}
			int dx = way[i + 1][0] - way[i][0], dy = way[i + 1][1] - way[i][1], n = Math.max(1, Math.max(Math.abs(dx), Math.abs(dy)));
			for (int k = i > 0 && piece(way, i - 1, plane) ? 1 : 0; k <= n; k++)
			{
				int tx = way[i][0] + Math.round(dx * (float) k / n), ty = way[i][1] + Math.round(dy * (float) k / n);
				if (Math.max(Math.abs(tx - x), Math.abs(ty - y)) <= reach)
				{
					out.add(new int[]{tx, ty});
				}
				else
				{
					gap(out);
				}
			}
		}
		return out;
	}

	private static void gap(List<int[]> out)
	{
		if (!out.isEmpty() && out.get(out.size() - 1) != null)
		{
			out.add(null);
		}
	}

	private static boolean piece(int[][] way, int i, int plane)
	{
		return i + 1 < way.length && way[i] != null && way[i + 1] != null && way[i][2] == plane && way[i + 1][2] == plane;
	}

	private static double distance(int[] a, int[] b, int x, int y)
	{
		double dx = b[0] - a[0], dy = b[1] - a[1], len = dx * dx + dy * dy;
		double t = len == 0 ? 0 : Math.max(0, Math.min(1, ((x - a[0]) * dx + (y - a[1]) * dy) / len));
		return Math.hypot(a[0] + t * dx - x, a[1] + t * dy - y);
	}
}
