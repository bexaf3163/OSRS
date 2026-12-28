package com.osrspath.bridge;

import java.util.ArrayList;
import java.util.Arrays;
import java.util.Collections;
import java.util.List;
import java.util.Objects;
import java.util.regex.Matcher;
import java.util.regex.Pattern;
import java.util.stream.Collectors;
import net.runelite.api.Skill;

/**
 * A puzzle window of a quest line (since 2.321.0): what to click next, by what the window shows now. The first word of the
 * text names the kind, and a kind this plugin does not know draws nothing. tools/qh-machines/qhm/puzzles.py writes them.
 */
abstract class Puzzle
{
	/**
	 * What the game shows: b a varbit, p a varp, l the level of a skill (since 2.325.0), c a value of the client (since 2.323.0); of a widget x and y its place, m its model, a its animation, r its turn, t its number, g its picture, v 1 if seen. Since 2.329.0 t is also the
	 * place of a single letter in the alphabet, and k the word the game picked: the told entry of the stage, then which of its words. */
	interface Window
	{
		int MISSING = Integer.MIN_VALUE;

		int read(char kind, int... id);

		/** The place of the child with this model (m) or picture (s) in a widget's list; -1 without one. */
		int child(char kind, int number, int... id);

		/** The part of an open window whose text or name has these words, or whose item or name is exactly this one: group.child or group.child.number; null without one. */
		int[] find(String words, boolean exact, int group, int child);
	}

	/** The buttons to frame: group.child, a number in its list, or a spot in a widget as x, y, width and height. */
	abstract List<int[]> buttons(Window w);

	/** The same for a field the app may leave out. */
	static Puzzle of(String g)
	{
		return g == null ? null : parse(g);
	}

	/** null for a text this plugin cannot read. */
	static Puzzle parse(String g)
	{
		int at = g.indexOf(' ');
		String rest = g.substring(at + 1);
		try
		{
			switch (at < 0 ? "" : g.substring(0, at))
			{
				case "grid":
					return new Grid(rest.split(" "));
				case "rules":
					return new Rules(rest);
				case "sums":
					return new Sums(rest.split(" "));
				case "jigsaw":
					return new Jigsaw(rest.split(" "));
				case "swap":
					return new Swap(rest.split(" "));
				case "emote":
					return new Emote(rest.split(" "));
				case "text":
				case "make":
					return new Text(rest, g.startsWith("make"));
				case "gear":
					return new Gear(rest);
				case "drag":
					return new Drag(rest.split(" "));
				case "code":
					return new Code(rest.split(" "));
				default:
					return null;
			}
		}
		catch (IllegalArgumentException | IndexOutOfBoundsException bad)
		{
			return null;
		}
	}

	private static int[] numbers(String text, String between)
	{
		return Arrays.stream(text.split(between)).mapToInt(Integer::parseInt).toArray();
	}

	private static int[] shifted(int[] button, int by)
	{
		int[] b = button.clone();
		b[b.length - 1] += by;
		return b;
	}

	private static List<int[]> marked(long bits, int size, int[] first)
	{
		List<int[]> out = new ArrayList<>();
		for (int i = 0; i < size; i++)
		{
			if ((bits >> i & 1) == 1)
			{
				out.add(shifted(first, i));
			}
		}
		return out;
	}

	/**
	 * Tiles in varbits side by side. "7811 624.2.0 0010..." is the first varbit, the first button and the wanted value of
	 * each tile (4: 0 or 2, a straight pipe). A number at the end, "420 147.4 111... 5", is the columns of a board where
	 * one click flips the 3 by 3 block.
	 */
	private static final class Grid extends Puzzle
	{
		private final int first;
		private final int[] button;
		private final int[] wanted;
		private final int columns;

		Grid(String[] p)
		{
			first = Integer.parseInt(p[0]);
			button = numbers(p[1], "\\.");
			wanted = numbers(p[2], "");
			columns = p.length > 3 ? Integer.parseInt(p[3]) : 0;
			if (wanted.length > 36 || columns < 0)
			{
				throw new IllegalArgumentException();
			}
		}

		@Override
		List<int[]> buttons(Window w)
		{
			long wrong = 0;
			for (int i = 0; i < wanted.length; i++)
			{
				int has = w.read('b', first + i);
				wrong |= (wanted[i] == 4 ? has % 2 == 0 : has == wanted[i]) ? 0 : 1L << i;
			}
			return marked(columns == 0 ? wrong : clicks(wrong, wanted.length, columns), wanted.length, button);
		}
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

	/** "b3356!0 x511.9-x511.10<4 > 510.136; ...": the first line whose values all hold names the button. */
	private static final class Rules extends Puzzle
	{
		private static final String VALUE = "([bcpxymartvk])(\\d+(?:\\.\\d+)*)";
		private static final Pattern CONDITION = Pattern.compile(VALUE + "(?:-" + VALUE + ")?([=!<>])(-?\\d+)");

		private static final class Condition
		{
			private char kind;
			private int[] id;
			/** Taken from the first value; null for none. */
			private int[] less;
			private char lessKind;
			private char test;
			private int than;

			boolean holds(Window w)
			{
				int a = w.read(kind, id);
				int b = less == null ? 0 : w.read(lessKind, less);
				if (a == Window.MISSING || b == Window.MISSING)
				{
					return false;
				}
				int d = a - b;
				return test == '=' ? d == than : test == '!' ? d != than : test == '<' ? d < than : d > than;
			}
		}

		private final List<List<Condition>> when = new ArrayList<>();
		private final List<int[]> button = new ArrayList<>();

		Rules(String text)
		{
			for (String line : text.split("; "))
			{
				String[] p = line.split(" > ");
				List<Condition> all = new ArrayList<>();
				for (String part : p[0].split(" "))
				{
					Matcher m = CONDITION.matcher(part);
					if (!m.matches())
					{
						throw new IllegalArgumentException(part);
					}
					Condition c = new Condition();
					c.kind = m.group(1).charAt(0);
					c.id = numbers(m.group(2), "\\.");
					c.less = m.group(4) == null ? null : numbers(m.group(4), "\\.");
					c.lessKind = c.less == null ? 0 : m.group(3).charAt(0);
					c.test = m.group(5).charAt(0);
					c.than = Integer.parseInt(m.group(6));
					all.add(c);
				}
				when.add(all);
				button.add(numbers(p[1], "\\."));
			}
		}

		@Override
		List<int[]> buttons(Window w)
		{
			for (int i = 0; i < when.size(); i++)
			{
				if (when.get(i).stream().allMatch(c -> c.holds(w)))
				{
					return Collections.singletonList(button.get(i));
				}
			}
			return Collections.emptyList();
		}
	}

	/**
	 * "665.19 665.26 665.32.0": the first sum over the columns, the first beside the rows, the first square. A marked square
	 * counts the number of its column in its row, and the number of its row in its column.
	 */
	private static final class Sums extends Puzzle
	{
		private static final int SIZE = 5;
		private final int[] columns;
		private final int[] rows;
		private final int[] square;
		private int[] asked;
		private List<int[]> answer = Collections.emptyList();

		Sums(String[] p)
		{
			columns = numbers(p[0], "\\.");
			rows = numbers(p[1], "\\.");
			square = numbers(p[2], "\\.");
		}

		@Override
		List<int[]> buttons(Window w)
		{
			int[] sums = new int[2 * SIZE];
			for (int i = 0; i < SIZE; i++)
			{
				sums[i] = w.read('t', shifted(rows, i));
				sums[SIZE + i] = w.read('t', shifted(columns, i));
			}
			if (!Arrays.equals(sums, asked))
			{
				asked = sums;
				answer = marked(Math.max(0, from(0, sums.clone())), SIZE * SIZE, square);
			}
			return answer;
		}

		/** The squares from this row on, as bits; -1 when the sums left cannot be met. */
		private static long from(int row, int[] left)
		{
			if (row == SIZE)
			{
				return Arrays.stream(left).allMatch(n -> n == 0) ? 0 : -1;
			}
			for (int mask = 0; mask < 1 << SIZE; mask++)
			{
				int[] now = left.clone();
				for (int c = 0; c < SIZE; c++)
				{
					now[row] -= (mask >> c & 1) * (c + 1);
					now[SIZE + c] -= (mask >> c & 1) * (row + 1);
				}
				long rest = now[row] != 0 || Arrays.stream(now).anyMatch(n -> n < 0) ? -1 : from(row + 1, now);
				if (rest >= 0)
				{
					return rest | (long) mask << row * SIZE;
				}
			}
			return -1;
		}
	}

	/**
	 * "6156,-1,... 6166,-1,... 305.2.0": the varbit with the number of each tile (-1: no tile there), the varbit of its turn,
	 * and the first tile. In a finished picture the numbers run from 1. Two tiles change places first, then all are turned.
	 */
	private static final class Swap extends Puzzle
	{
		private final int[] number;
		private final int[] turn;
		private final int[] tile;

		Swap(String[] p)
		{
			number = numbers(p[0], ",");
			turn = "-".equals(p[1]) ? new int[number.length] : numbers(p[1], ",");
			tile = numbers(p[2], "\\.");
			if (number.length != turn.length)
			{
				throw new IllegalArgumentException();
			}
		}

		@Override
		List<int[]> buttons(Window w)
		{
			List<int[]> turned = new ArrayList<>();
			int wrong = -1;
			int wants = 0;
			for (int i = 0, n = 0; i < number.length; i++)
			{
				if (number[i] < 0)
				{
					continue;
				}
				n++;
				int has = w.read('b', number[i]);
				if (wrong >= 0 && has == wants)
				{
					return Arrays.asList(shifted(tile, wrong), shifted(tile, i));
				}
				if (wrong < 0 && has != n)
				{
					wrong = i;
					wants = n;
				}
				if (turn[i] > 0 && w.read('b', turn[i]) != 0)
				{
					turned.add(shifted(tile, i));
				}
			}
			return wrong < 0 ? turned : Collections.emptyList();
		}
	}

	/** "15165 16,10,... 838.32.0 838.4": varbits with the squares of the charges, where each belongs, the first square, the button at the end. */
	private static final class Drag extends Puzzle
	{
		private final int first;
		private final int[] goal;
		private final int[] square;
		private final int[] button;

		Drag(String[] p)
		{
			first = Integer.parseInt(p[0]);
			goal = numbers(p[1], ",");
			square = numbers(p[2], "\\.");
			button = numbers(p[3], "\\.");
		}

		@Override
		List<int[]> buttons(Window w)
		{
			for (int i = 0; i < goal.length; i++)
			{
				int at = w.read('b', first + i);
				if (at != goal[i])
				{
					return Arrays.asList(shifted(square, at), shifted(square, goal[i]));
				}
			}
			return Collections.singletonList(button);
		}
	}

	/**
	 * Mastermind: "9481 9477 622.38 9 622.8 7 622.33 2264 2265 2244,2259,...": the varbit of the guesses made and of the first place, the row of the
	 * first guess and the step to the next one, the button of the first place and its step, the button that tries the code, the picture of a right
	 * place and of a wrong place, and the pictures of the symbols. Row children: the 4 symbols, then their 4 ticks.
	 */
	private static final class Code extends Puzzle
	{
		private static final int PLACES = 4;
		private final int guesses;
		private final int first;
		private final int[] row;
		private final int rowStep;
		private final int[] button;
		private final int buttonStep;
		private final int[] go;
		private final int right;
		private final int near;
		private final List<Integer> symbols;

		Code(String[] p)
		{
			guesses = Integer.parseInt(p[0]);
			first = Integer.parseInt(p[1]);
			row = numbers(p[2], "\\.");
			rowStep = Integer.parseInt(p[3]);
			button = numbers(p[4], "\\.");
			buttonStep = Integer.parseInt(p[5]);
			go = numbers(p[6], "\\.");
			right = Integer.parseInt(p[7]);
			near = Integer.parseInt(p[8]);
			symbols = Arrays.stream(numbers(p[9], ",")).boxed().collect(Collectors.toList());
		}

		@Override
		List<int[]> buttons(Window w)
		{
			List<int[]> tried = new ArrayList<>(), out = new ArrayList<>();
			for (int i = 0; i < Math.min(8, w.read('b', guesses)); i++)
			{
				int[] at = shifted(row, i * rowStep), guess = new int[PLACES + 2];
				for (int j = 0; j < PLACES; j++)
				{
					guess[j] = symbols.indexOf(w.read('g', at[0], at[1], j));
					int tick = w.read('g', at[0], at[1], PLACES + j);
					guess[PLACES] += tick == right ? 1 : 0;
					guess[PLACES + 1] += tick == near ? 1 : 0;
				}
				if (Arrays.stream(guess).anyMatch(x -> x < 0))
				{
					return out; // the row is not drawn yet
				}
				tried.add(guess);
			}
			int[] next = next(tried, symbols.size());
			for (int j = 0; next != null && j < PLACES; j++)
			{
				if (w.read('b', first + j) != next[j] + 1)
				{
					out.add(shifted(button, j * buttonStep));
				}
			}
			return next == null || !out.isEmpty() ? out : Collections.singletonList(go);
		}

		/** The first code that fits every answer, two pairs at the start: at most 8 guesses. Null when nothing fits. */
		private static int[] next(List<int[]> tried, int symbols)
		{
			for (int n = 0; n < Math.pow(symbols, PLACES); n++)
			{
				int[] code = tried.isEmpty() ? new int[] {0, 0, 1, 1} : new int[PLACES];
				for (int j = PLACES - 1, rest = n; !tried.isEmpty() && j >= 0; j--, rest /= symbols)
				{
					code[j] = rest % symbols;
				}
				if (tried.stream().allMatch(g -> answers(code, g)))
				{
					return code;
				}
			}
			return null;
		}

		private static boolean answers(int[] code, int[] guess)
		{
			int same = 0, both = 0;
			int[] left = guess.clone();
			for (int j = 0; j < PLACES; j++)
			{
				same += code[j] == guess[j] ? 1 : 0;
				for (int k = 0; k < PLACES; k++)
				{
					if (left[k] == code[j])
					{
						left[k] = -1;
						both++;
						break;
					}
				}
			}
			return same == guess[PLACES] && both - same == guess[PLACES + 1];
		}
	}

	/** "922.0 922.7 57106,194,121 ...": the window, its loose pieces, and each piece's model with its spot in the window. */
	private static final class Jigsaw extends Puzzle
	{
		private static final int SPOT = 50;
		private final int[] window;
		private final int[] loose;
		private final List<int[]> pieces;

		Jigsaw(String[] p)
		{
			window = numbers(p[0], "\\.");
			loose = numbers(p[1], "\\.");
			pieces = Arrays.stream(p).skip(2).map(x -> numbers(x, ",")).collect(Collectors.toList());
			if (pieces.stream().anyMatch(x -> x.length != 3))
			{
				throw new IllegalArgumentException();
			}
		}

		@Override
		List<int[]> buttons(Window w)
		{
			for (int[] piece : pieces)
			{
				int at = w.child('m', piece[0], loose);
				if (at >= 0)
				{
					int[] button = {loose[0], loose[1], at};
					return w.read('r', button) != 0 ? Collections.singletonList(button)
						: Arrays.asList(button, new int[]{window[0], window[1], piece[1], piece[2], SPOT, SPOT});
				}
			}
			return Collections.emptyList();
		}
	}

	/** "2426": the button with this picture in the emote tab. "2420 705 703": the varbit that chooses the picture, counted from 1 (since 2.323.0). */
	private static final class Emote extends Puzzle
	{
		private final int[] picture;

		Emote(String[] p)
		{
			picture = Arrays.stream(p).mapToInt(Integer::parseInt).toArray();
		}

		@Override
		List<int[]> buttons(Window w)
		{
			int chosen = picture.length == 1 ? 0 : w.read('b', picture[0]);
			int at = chosen < 0 || chosen >= picture.length || (chosen == 0 && picture.length > 1) ? -1 : w.child('s', picture[chosen], 216, 2);
			return at < 0 ? Collections.emptyList() : Collections.singletonList(new int[] {216, 2, at});
		}
	}

	/** "187.3,219.1 Grand Exchange": the row with these words in the first open list. "270.14 Ball of wool|Bow string": one of these products (since 2.324.0). */
	private static final class Text extends Puzzle
	{
		private final int[][] lists;
		private final String[] words;
		private final boolean exact;

		Text(String text, boolean exact)
		{
			this.exact = exact;
			int space = text.indexOf(' ');
			lists = Arrays.stream(text.substring(0, space).split(",")).map(list -> numbers(list, "\\.")).toArray(int[][]::new);
			words = text.substring(space + 1).split("\\|");
		}

		@Override
		List<int[]> buttons(Window w)
		{
			for (int[] list : lists)
			{
				for (String word : words)
				{
					int[] at = w.find(word, exact, list[0], list[1]);
					if (at != null)
					{
						return Collections.singletonList(at);
					}
				}
			}
			return Collections.emptyList();
		}
	}

	/** The items of the player's best style in a list: "gear 260.42 melee items;ranged items;magic items", with | between the items. */
	private static final class Gear extends Puzzle
	{
		private final int[] list;
		private final String[][] sets;

		Gear(String text)
		{
			int space = text.indexOf(' ');
			list = numbers(text.substring(0, space), "\\.");
			sets = Arrays.stream(text.substring(space + 1).split(";")).map(set -> set.split("\\|")).toArray(String[][]::new);
			if (sets.length != 3)
			{
				throw new IllegalArgumentException();
			}
		}

		@Override
		List<int[]> buttons(Window w)
		{
			int melee = 2 * (w.read('l', Skill.ATTACK.ordinal()) + w.read('l', Skill.STRENGTH.ordinal()));
			int ranged = 3 * w.read('l', Skill.RANGED.ordinal());
			int magic = 3 * w.read('l', Skill.MAGIC.ordinal());
			String[] best = sets[melee >= Math.max(ranged, magic) ? 0 : ranged > magic ? 1 : 2];
			return Arrays.stream(best).map(item -> w.find(item, true, list[0], list[1])).filter(Objects::nonNull).collect(Collectors.toList());
		}
	}
}
