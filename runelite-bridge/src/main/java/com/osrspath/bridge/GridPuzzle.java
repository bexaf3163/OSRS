package com.osrspath.bridge;

import java.util.ArrayList;
import java.util.List;
import java.util.function.IntUnaryOperator;

/**
 * A puzzle window of tiles (since 2.321.0) that the game keeps in varbits side by side: which tiles are still to click.
 * "7811 624.2.0 0010..." is the first varbit, the first button and the wanted value of each tile (4: 0 or 2, a straight
 * pipe). A number at the end, "420 147.4 111... 5", is the columns of a board where one click flips the 3 by 3 block.
 */
final class GridPuzzle
{
	private final int first;
	private final int[] button;
	private final String wanted;
	private final int columns;

	private GridPuzzle(int first, int[] button, String wanted, int columns)
	{
		this.first = first;
		this.button = button;
		this.wanted = wanted;
		this.columns = columns;
	}

	/** null for a bad text. */
	static GridPuzzle parse(String g)
	{
		if (!g.matches("\\d{1,5} \\d{1,4}(\\.\\d{1,4}){1,2} [0-4]{1,36}( [1-6])?"))
		{
			return null;
		}
		String[] p = g.split(" ");
		return new GridPuzzle(Integer.parseInt(p[0]), QuestWay.buttons(p[1]).get(0), p[2], p.length > 3 ? Integer.parseInt(p[3]) : 0);
	}

	boolean reads(int varbit)
	{
		return varbit >= first && varbit < first + wanted.length();
	}

	/** The buttons to click, for the values the varbits have now. */
	List<int[]> buttons(IntUnaryOperator varbit)
	{
		long wrong = 0;
		for (int i = 0; i < wanted.length(); i++)
		{
			int has = varbit.applyAsInt(first + i);
			int want = wanted.charAt(i) - '0';
			wrong |= (want == 4 ? has % 2 == 0 : has == want) ? 0 : 1L << i;
		}
		long click = columns == 0 ? wrong : clicks(wrong, wanted.length(), columns);
		List<int[]> out = new ArrayList<>();
		for (int i = 0; i < wanted.length(); i++)
		{
			if ((click >> i & 1) == 1)
			{
				int[] b = button.clone();
				b[b.length - 1] += i;
				out.add(b);
			}
		}
		return out;
	}

	/** The fewest clicks that turn exactly these tiles, as bits; 0 when no clicks do. One equation per tile, modulo 2. */
	static long clicks(long wrong, int size, int columns)
	{
		long[] rows = new long[size];
		for (int i = 0; i < size; i++)
		{
			rows[i] = (wrong >> i & 1) << size;
			for (int j = 0; j < size; j++)
			{
				boolean near = Math.abs(i % columns - j % columns) <= 1 && Math.abs(i / columns - j / columns) <= 1;
				rows[i] |= near ? 1L << j : 0;
			}
		}
		int[] pivot = new int[size];
		List<Integer> free = new ArrayList<>();
		int used = 0;
		for (int c = 0; c < size; c++)
		{
			int at = used;
			while (at < size && (rows[at] >> c & 1) == 0)
			{
				at++;
			}
			if (at == size)
			{
				free.add(c);
				continue;
			}
			long row = rows[at];
			rows[at] = rows[used];
			rows[used] = row;
			for (int i = 0; i < size; i++)
			{
				rows[i] ^= i != used && (rows[i] >> c & 1) == 1 ? row : 0;
			}
			pivot[used++] = c;
		}
		for (int i = used; i < size; i++)
		{
			if (rows[i] != 0)
			{
				return 0;
			}
		}
		// Tiles without an equation of their own are tried both ways: 9 of them on the 5 by 5 door, 512 boards.
		long best = -1;
		for (int pick = 0; pick < 1 << free.size(); pick++)
		{
			long x = 0;
			for (int f = 0; f < free.size(); f++)
			{
				x |= (long) (pick >> f & 1) << free.get(f);
			}
			long all = x;
			for (int i = 0; i < used; i++)
			{
				all |= (long) (Long.bitCount(rows[i] & (x | 1L << size)) & 1) << pivot[i];
			}
			best = Long.bitCount(all) < Long.bitCount(best) ? all : best;
		}
		return best;
	}
}
