package com.osrspath.bridge;

import static org.junit.Assert.assertArrayEquals;
import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertNull;
import static org.junit.Assert.assertTrue;

import java.util.Arrays;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.Random;
import java.util.stream.Collectors;
import org.junit.Test;

/** What a puzzle window frames, by what it shows. */
public class PuzzleTest
{
	/** The values of a window by name: "b420", "x511.9". */
	private static final class Screen implements Puzzle.Window
	{
		private final Map<String, Integer> values = new HashMap<>();
		private final List<Integer> models;

		private int[] list = {};
		private List<String> rows = List.of();

		Screen rows(int group, int child, String... texts)
		{
			list = new int[] {group, child};
			rows = Arrays.asList(texts);
			return this;
		}

		@Override
		public int[] find(String words, boolean exact, int group, int child)
		{
			int at = Arrays.equals(list, new int[] {group, child}) ? (int) rows.stream().takeWhile(r -> exact ? !r.equals(words) : !r.contains(words)).count() : rows.size();
			return at < rows.size() ? new int[] {group, child, at} : null;
		}

		Screen(Integer... models)
		{
			this.models = Arrays.asList(models);
		}

		Screen set(String name, int value)
		{
			values.put(name, value);
			return this;
		}

		@Override
		public int read(char kind, int... id)
		{
			String name = kind + Arrays.stream(id).mapToObj(String::valueOf).collect(Collectors.joining("."));
			return values.getOrDefault(name, kind == 'b' || kind == 'c' || kind == 'p' || kind == 'v' ? 0 : MISSING);
		}

		@Override
		public int child(char kind, int number, int... id)
		{
			return models.indexOf(number);
		}
	}

	private static String framed(Puzzle p, Screen s)
	{
		return p.buttons(s).stream().map(b -> Arrays.stream(b).mapToObj(String::valueOf).collect(Collectors.joining("."))).collect(Collectors.joining(" "));
	}

	private static final Puzzle DOOR = Puzzle.parse("grid 420 147.4 1111111111111111111111111 5");

	private static Screen board(int[] tiles)
	{
		Screen s = new Screen();
		for (int i = 0; i < tiles.length; i++)
		{
			s.set("b" + (420 + i), tiles[i]);
		}
		return s;
	}

	private static void click(int[] board, int at)
	{
		for (int i = 0; i < 25; i++)
		{
			if (Math.abs(i % 5 - at % 5) <= 1 && Math.abs(i / 5 - at / 5) <= 1)
			{
				board[i] ^= 1;
			}
		}
	}

	@Test
	public void theFramedTilesTurnTheWholeDoorToGold()
	{
		Random random = new Random(7);
		for (int round = 0; round < 200; round++)
		{
			int[] board = new int[25];
			Arrays.fill(board, 1);
			int made = random.nextInt(12);
			for (int i = 0; i < made; i++)
			{
				click(board, random.nextInt(25));
			}
			List<int[]> todo = DOOR.buttons(board(board));
			assertTrue(todo.size() + " clicks for " + made, todo.size() <= made);
			for (int[] b : todo)
			{
				int left = DOOR.buttons(board(board)).size();
				click(board, b[1] - 4);
				assertEquals("one frame less with each click", left - 1, DOOR.buttons(board(board)).size());
			}
			assertEquals(25, Arrays.stream(board).sum());
		}
		int[] odd = new int[25];
		Arrays.fill(odd, 1, 25, 1);
		assertEquals("no clicks turn one corner alone", "", framed(DOOR, board(odd)));
	}

	@Test
	public void thePowerGridFramesItsWrongTiles()
	{
		Puzzle grid = Puzzle.parse("grid 7811 624.2.0 0144");
		assertEquals("a straight pipe fits both ways", "624.2.1 624.2.3",
			framed(grid, new Screen().set("b7811", 0).set("b7812", 3).set("b7813", 2).set("b7814", 1)));
	}

	@Test
	public void theFirstRuleThatHoldsNamesTheButton()
	{
		Puzzle pipes = Puzzle.parse("rules b3343=1 m511.9!22547 > 511.15; b3343=1 x511.9-x511.10<-2 > 511.19; m511.9!22547 > 511.9");
		Screen s = new Screen().set("m511.9", 1).set("x511.9", 10).set("x511.10", 20);
		assertEquals("not selected yet", "511.9", framed(pipes, s));
		assertEquals("turn it", "511.15", framed(pipes, s.set("b3343", 1)));
		assertEquals("then move it", "511.19", framed(pipes, s.set("m511.9", 22547)));
		assertEquals("in place", "", framed(pipes, s.set("x511.9", 19)));
		assertEquals("a closed window has no values", "", framed(pipes, new Screen()));
	}

	@Test
	public void theFramedSquaresAddUpToEverySum()
	{
		Puzzle door = Puzzle.parse("sums 665.19 665.26 665.32.0");
		Random random = new Random(3);
		for (int round = 0; round < 300; round++)
		{
			int[] sums = new int[10];
			for (int i = 0; i < 25; i++)
			{
				boolean marked = random.nextBoolean();
				sums[i / 5] += marked ? i % 5 + 1 : 0;
				sums[5 + i % 5] += marked ? i / 5 + 1 : 0;
			}
			Screen s = new Screen();
			for (int i = 0; i < 5; i++)
			{
				s.set("t665." + (26 + i), sums[i]).set("t665." + (19 + i), sums[5 + i]);
			}
			int[] left = sums.clone();
			for (int[] b : door.buttons(s))
			{
				left[b[2] / 5] -= b[2] % 5 + 1;
				left[5 + b[2] % 5] -= b[2] / 5 + 1;
			}
			assertArrayEquals(new int[10], left);
		}
		assertEquals("no window", "", framed(door, new Screen()));
	}

	@Test
	public void anEggPieceIsTurnedAndThenGetsItsSpot()
	{
		Puzzle egg = Puzzle.parse("jigsaw 922.0 922.7 57106,194,121 57109,217,27");
		Screen s = new Screen(5, 57109).set("r922.7.1", 256);
		assertEquals("922.7.1", framed(egg, s));
		assertEquals("922.7.1 922.0.217.27.50.50", framed(egg, s.set("r922.7.1", 0)));
	}

	@Test
	public void twoTilesChangePlacesBeforeAnyIsTurned()
	{
		Puzzle map = Puzzle.parse("swap 61,-1,62,63 71,-1,72,73 305.2.0");
		Screen s = new Screen().set("b61", 3).set("b62", 2).set("b63", 1).set("b72", 1);
		assertEquals("305.2.0 305.2.3", framed(map, s));
		assertEquals("305.2.2", framed(map, s.set("b61", 1).set("b63", 3)));
		assertEquals("", framed(map, s.set("b72", 0)));
	}

	@Test
	public void aChargeIsDraggedToItsSquareThenTheButton()
	{
		Puzzle golem = Puzzle.parse("drag 15165 16,10 838.32.0 838.4");
		Screen s = new Screen().set("b15165", 16).set("b15166", 3);
		assertEquals("838.32.3 838.32.10", framed(golem, s));
		assertEquals("838.4", framed(golem, s.set("b15166", 10)));
	}

	@Test
	public void aTextOfALaterPluginDrawsNothing()
	{
		for (String g : new String[]{"", "maze 1 2", "grid 420 147.4", "grid x 147.4 11", "rules b1=1", "rules q1=1 > 1.2", "sums 1.2", "jigsaw 1.2 1.3 7,8", "swap 1,2 3 1.2.0"})
		{
			assertNull(g, Puzzle.parse(g));
		}
	}

	@Test
	public void aRowIsFoundByItsWords()
	{
		Screen trees = new Screen().rows(187, 3, "1: Tree Gnome Village", "2: Gnome Stronghold", "4: Grand Exchange");
		Puzzle exchange = Puzzle.parse("text 219.1,187.3 Grand Exchange");
		assertEquals("187.3.2", framed(exchange, trees));
		assertEquals("another list is open", "", framed(exchange, new Screen().rows(300, 16, "Grand Exchange")));
	}

	@Test
	public void aProductIsFramedByItsWholeName()
	{
		Screen make = new Screen().rows(270, 14, "Maple shortbow (u)", "Maple longbow (u)", "Maple longbow");
		assertEquals("270.14.2", framed(Puzzle.parse("make 270.14,312.0 Maple longbow"), make));
		assertEquals("one of several", "270.14.1", framed(Puzzle.parse("make 270.14,312.0 Oak longbow (u)|Maple longbow (u)"), make));
	}

	@Test
	public void theDialsOfAFairyRingTurnToTheCode()
	{
		// ringWindow("AJR") of the app, for a code the player has not been to: J is the dial's value 3, R its value 2.
		Puzzle ajr = Puzzle.parse("rules b3997=1 v381.24=1 b3985!0 > 381.24; v398.19=1 b3985!0 > 398.19; v398.21=1 b3986!3 > 398.21; v398.23=1 b3987!2 > 398.23; v398.26=1 > 398.26");
		Screen ring = new Screen().set("v398.19", 1).set("v398.21", 1).set("v398.23", 1).set("v398.26", 1).set("v381.24", 1).set("b3985", 1);
		assertEquals("398.19", framed(ajr, ring));
		assertEquals("the travel log takes one click", "381.24", framed(ajr, ring.set("b3997", 1)));
		assertEquals("398.21", framed(ajr, ring.set("b3985", 0)));
		assertEquals("398.23", framed(ajr, ring.set("b3986", 3)));
		assertEquals("teleport", "398.26", framed(ajr, ring.set("b3987", 2)));
	}

	@Test
	public void anEmoteIsFoundByItsPicture()
	{
		Screen tab = new Screen(700, 701, 705, 2426);
		assertEquals("216.2.3", framed(Puzzle.parse("emote 2426"), tab));
		assertEquals("not in the list", "", framed(Puzzle.parse("emote 714"), tab));
		Puzzle mimic = Puzzle.parse("emote 2420 705 703");
		assertEquals("nothing asked yet", "", framed(mimic, tab));
		assertEquals("216.2.2", framed(mimic, tab.set("b2420", 1)));
	}

	private static Puzzle ofLine(String step, String line) throws Exception
	{
		String all = new String(java.nio.file.Files.readAllBytes(java.nio.file.Paths.get("../src/data/generated/questWays.json")), java.nio.charset.StandardCharsets.UTF_8);
		return Puzzle.parse(new com.google.gson.Gson().fromJson(all, com.google.gson.JsonObject.class).getAsJsonObject(step).getAsJsonObject(line).get("g").getAsString());
	}

	@Test
	public void theDialsOfALockTurnTheShortWay() throws Exception
	{
		Puzzle nalia = ofLine("S9-49", "enterCode");
		int[] dials = {1, 9, 4, 0, 9};
		Screen s = new Screen().set("v809.4", 1);
		int clicks = 0;
		while (true)
		{
			for (int i = 0; i < 5; i++)
			{
				s.set("c" + (1113 + i), dials[i]);
			}
			String next = framed(nalia, s);
			if (next.equals("809.5"))
			{
				break;
			}
			int button = Integer.parseInt(next.substring("809.4.".length())) - 3;
			dials[button / 7] = Math.floorMod(dials[button / 7] + (button % 7 == 0 ? -1 : 1), 10);
			assertTrue("no end", ++clicks < 30);
		}
		assertEquals("[3, 3, 4, 4, 9]", Arrays.toString(dials));
		assertEquals(2 + 4 + 0 + 4 + 0, clicks);
	}

	@Test
	public void aWrongArrowIsTakenBack() throws Exception
	{
		Puzzle gate = ofLine("S9-157", "openNorthGate");
		Screen s = new Screen().set("c1119", 0).set("c1120", 0);
		assertEquals("left", "810.8", framed(gate, s));
		assertEquals("then up", "810.6", framed(gate, s.set("c1119", 3).set("c1120", 1)));
		assertEquals("right was wrong", "810.14", framed(gate, s.set("c1119", 7).set("c1120", 2)));
		assertEquals("all 4 are in", "810.15", framed(gate, s.set("c1119", 179).set("c1120", 4)));
	}

	@Test
	public void theSpiceBoxGetsItsCode() throws Exception
	{
		Puzzle box = ofLine("S9-115", "enterCodeWrapper");
		Screen s = new Screen().set("v888.1", 1);
		assertEquals("888.6.2", framed(box, s));
		assertEquals("888.6.8", framed(box, s.set("t888.5.0", 2)));
		assertEquals("a wrong digit", "888.6.20", framed(box, s.set("t888.5.1", 7)));
		assertEquals("888.7", framed(box, s.set("t888.5.1", 5).set("t888.5.2", 4).set("t888.5.3", 6)));
	}

	@Test
	public void theBalloonReachesTaverley() throws Exception
	{
		Puzzle flight = ofLine("S9-14", "doPuzzle");
		Map<String, Integer> lift = Map.of("471.17", 2, "471.24", 1, "471.27", 0, "471.6", -1, "471.9", -2);
		int[] end = {5, 8, 5}, length = {20, 20, 20}, start = {5, 5, 8};
		for (int map = 0; map < 3; map++)
		{
			int height = start[map];
			for (int x = 0; x < length[map]; x++)
			{
				height += lift.get(framed(flight, new Screen().set("b2884", map + 1).set("b2882", x).set("b2883", height)));
			}
			assertEquals("map " + (map + 1), end[map], height);
		}
	}

	/** Every puzzle the app sends is one this plugin reads. */
	@Test
	public void theAppsPuzzlesAreRead() throws Exception
	{
		String all = new String(java.nio.file.Files.readAllBytes(java.nio.file.Paths.get("../src/data/generated/questWays.json")), java.nio.charset.StandardCharsets.UTF_8);
		java.util.regex.Matcher m = java.util.regex.Pattern.compile("\"g\":\"([^\"]+)\"").matcher(all);
		int found = 0;
		while (m.find())
		{
			assertTrue(m.group(1), Puzzle.parse(m.group(1)) != null);
			found++;
		}
		assertTrue(found + " puzzles", found >= 42);
	}

	@Test
	public void theBestStylePicksTheGear()
	{
		Puzzle gear = Puzzle.parse("gear 260.42 Whip|Helm;Bow;Staff");
		Screen w = new Screen().rows(260, 42, "Staff", "Helm", "Bow", "Whip").set("l0", 60).set("l2", 60).set("l4", 80).set("l6", 70);
		assertEquals("melee 120 ties ranged 80 x 1.5", "260.42.3 260.42.1", text(gear.buttons(w)));
		assertEquals("260.42.0", text(gear.buttons(w.set("l6", 90))));
		assertEquals("260.42.2", text(gear.buttons(w.set("l4", 95))));
	}

	private static String text(List<int[]> buttons)
	{
		return buttons.stream().map(b -> b[0] + "." + b[1] + "." + b[2]).collect(java.util.stream.Collectors.joining(" "));
	}
}
